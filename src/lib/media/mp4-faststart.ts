// Browser-safe MP4/MOV "faststart": moves the `moov` index in front of `mdat` so a video
// starts playing before it has fully downloaded. Only box headers and the (small) moov box
// are read into memory; the media data is streamed from the original Blob by reference.
// Anything unexpected returns the ORIGINAL file untouched, so this can never corrupt an upload.

type Box = { type: string; start: number; size: number; header: number };

export type Mp4Analysis = {
  /** moov already precedes mdat (or the file is not a plain MP4/MOV). */
  alreadyFast: boolean;
  videoCodec: string | null;
};

export type FaststartResult = {
  blob: Blob;
  changed: boolean;
  videoCodec: string | null;
  reason?: string;
};

const MAX_MOOV_BYTES = 64 * 1024 * 1024;
const MAX_TOP_LEVEL_BOXES = 5000;
const CONTAINERS = new Set(["moov", "trak", "mdia", "minf", "stbl"]);

const ascii = (view: DataView, offset: number) =>
  String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));

async function readBytes(blob: Blob, start: number, end: number): Promise<DataView> {
  return new DataView(await blob.slice(start, end).arrayBuffer());
}

async function topLevelBoxes(blob: Blob): Promise<Box[] | null> {
  const boxes: Box[] = [];
  let pos = 0;
  while (pos < blob.size) {
    if (boxes.length > MAX_TOP_LEVEL_BOXES || pos + 8 > blob.size) return null;
    const head = await readBytes(blob, pos, Math.min(pos + 16, blob.size));
    let size = head.getUint32(0);
    const type = ascii(head, 4);
    let header = 8;
    if (size === 1) {
      if (head.byteLength < 16) return null;
      const big = head.getBigUint64(8);
      if (big > BigInt(Number.MAX_SAFE_INTEGER)) return null;
      size = Number(big);
      header = 16;
    } else if (size === 0) {
      size = blob.size - pos; // box runs to end of file
    }
    if (size < header || pos + size > blob.size) return null;
    boxes.push({ type, start: pos, size, header });
    pos += size;
  }
  return boxes;
}

type Walk = { offsetsPatched: number; videoCodec: string | null; ok: boolean; minOffset: number };

/** Walks moov; when `shift` is non-null, adds it to every chunk offset (stco/co64) in place. */
function walkMoov(view: DataView, start: number, end: number, shift: number | null, state: Walk, track: { vide: boolean }): void {
  let pos = start;
  while (pos + 8 <= end && state.ok) {
    let size = view.getUint32(pos);
    const type = ascii(view, pos + 4);
    let header = 8;
    if (size === 1) {
      const big = view.getBigUint64(pos + 8);
      if (big > BigInt(Number.MAX_SAFE_INTEGER)) { state.ok = false; return; }
      size = Number(big);
      header = 16;
    } else if (size === 0) size = end - pos;
    if (size < header || pos + size > end) { state.ok = false; return; }
    const body = pos + header;
    const boxEnd = pos + size;

    if (type === "cmov" || type === "mvex") { state.ok = false; return; } // compressed / fragmented
    if (type === "trak") track.vide = false;
    if (CONTAINERS.has(type)) {
      walkMoov(view, body, boxEnd, shift, state, track);
    } else if (type === "hdlr" && body + 12 <= boxEnd) {
      track.vide = ascii(view, body + 8) === "vide";
    } else if (type === "stsd" && body + 16 <= boxEnd) {
      if (track.vide && state.videoCodec === null) state.videoCodec = ascii(view, body + 12);
    } else if (type === "stco" || type === "co64") {
      const wide = type === "co64";
      const count = view.getUint32(body + 4);
      const entry = wide ? 8 : 4;
      if (body + 8 + count * entry > boxEnd) { state.ok = false; return; }
      for (let i = 0; i < count; i++) {
        const at = body + 8 + i * entry;
        if (wide) {
          const value = view.getBigUint64(at);
          if (value > BigInt(Number.MAX_SAFE_INTEGER)) { state.ok = false; return; }
          const n = Number(value);
          state.minOffset = Math.min(state.minOffset, n);
          if (shift !== null) view.setBigUint64(at, BigInt(n + shift));
        } else {
          const n = view.getUint32(at);
          state.minOffset = Math.min(state.minOffset, n);
          if (shift !== null) {
            if (n + shift > 0xffffffff) { state.ok = false; return; } // would need co64: leave file alone
            view.setUint32(at, n + shift);
          }
        }
        state.offsetsPatched++;
      }
    }
    pos = boxEnd;
  }
}

export async function analyzeMp4(file: Blob): Promise<Mp4Analysis> {
  const result = await faststartMp4(file, true);
  return { alreadyFast: !result.changed && result.reason === "already-fast", videoCodec: result.videoCodec };
}

/** Returns a faststart copy of `file` when it is a plain MP4/MOV with moov after mdat. */
export async function faststartMp4(file: Blob, analyzeOnly = false): Promise<FaststartResult> {
  const keep = (reason: string, videoCodec: string | null = null): FaststartResult => ({ blob: file, changed: false, videoCodec, reason });
  try {
    if (file.size < 32) return keep("too-small");
    const boxes = await topLevelBoxes(file);
    if (!boxes) return keep("unparseable");
    const moovIndex = boxes.findIndex((b) => b.type === "moov");
    const firstMdat = boxes.findIndex((b) => b.type === "mdat");
    if (moovIndex < 0 || firstMdat < 0) return keep("no-moov-or-mdat");
    if (boxes.some((b) => b.type === "moof")) return keep("fragmented");
    const moov = boxes[moovIndex];
    if (moov.size > MAX_MOOV_BYTES) return keep("moov-too-large");

    const moovView = await readBytes(file, moov.start, moov.start + moov.size);
    const probe: Walk = { offsetsPatched: 0, videoCodec: null, ok: true, minOffset: Number.MAX_SAFE_INTEGER };
    walkMoov(moovView, moov.header, moov.size, null, probe, { vide: false });
    if (!probe.ok) return keep("moov-unsupported", probe.videoCodec);
    if (moovIndex < firstMdat) return keep("already-fast", probe.videoCodec);
    if (analyzeOnly) return keep("needs-faststart", probe.videoCodec);

    const insertAt = boxes[firstMdat].start;
    if (probe.offsetsPatched === 0 || probe.minOffset < insertAt) return keep("offsets-outside-mdat", probe.videoCodec);

    const patched: Walk = { offsetsPatched: 0, videoCodec: null, ok: true, minOffset: Number.MAX_SAFE_INTEGER };
    walkMoov(moovView, moov.header, moov.size, moov.size, patched, { vide: false });
    if (!patched.ok) return keep("offset-overflow", probe.videoCodec);

    const parts: BlobPart[] = [];
    for (let i = 0; i < boxes.length; i++) {
      if (i === firstMdat) parts.push(moovView.buffer as ArrayBuffer);
      if (i === moovIndex) continue;
      const b = boxes[i];
      parts.push(file.slice(b.start, b.start + b.size));
    }
    const out = new Blob(parts, { type: file.type });
    if (out.size !== file.size) return keep("size-mismatch", probe.videoCodec);
    return { blob: out, changed: true, videoCodec: probe.videoCodec };
  } catch {
    return keep("error");
  }
}
