"use client";

import Image from "next/image";
import { useState } from "react";

// Photos from these hosts are resized and converted by Next.js. Anything else is shown as-is.
const OPTIMIZED_HOSTS = (process.env.NEXT_PUBLIC_IMAGE_HOSTS || "img.enesproperty.com")
  .split(",")
  .map((host) => host.trim().toLowerCase())
  .filter(Boolean);

function canOptimize(src: string) {
  try {
    const url = new URL(src);
    return url.protocol === "https:" && OPTIMIZED_HOSTS.includes(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

type ListingImageProps = {
  src: string;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
};

/** Fills its (relatively positioned) parent. Falls back to the original photo if optimisation fails. */
export function ListingImage({ src, alt, sizes, priority = false, className = "" }: ListingImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !canOptimize(src)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        className={`absolute inset-0 h-full w-full object-cover ${className}`}
      />
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}
