// Pure multipart helpers shared by the server and the self-tests. No dependencies.
/** R2 needs every part except the last to be at least 5 MiB, and all non-final parts to be the same size. */
export const PART_SIZE = 8 * 1024 * 1024;
export const partCount = (byteSize: number) => Math.ceil(byteSize / PART_SIZE);
/** Size the given 1-based part must have for a file of byteSize bytes. */
export const expectedPartSize = (partNumber: number, byteSize: number) => (partNumber < partCount(byteSize) ? PART_SIZE : byteSize - PART_SIZE * (partCount(byteSize) - 1));
export const isUploadId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9._~+=\/-]{8,1024}$/.test(value);
