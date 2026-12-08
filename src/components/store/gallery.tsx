"use client";

import { useState } from "react";
import { imageSrcSet, imageUrl } from "@/lib/images";

/** Product page photos: one large image, thumbnails underneath to switch. */
export function ProductGallery({ name, images }: { name: string; images: string[] }) {
  const [active, setActive] = useState(0);
  const src = images[active] ?? images[0];

  return (
    <div className="space-y-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageUrl(src, 900)}
        srcSet={imageSrcSet(src, [450, 700, 900, 1200])}
        sizes="(min-width: 768px) 50vw, 100vw"
        alt={name}
        className="aspect-square w-full rounded-store bg-store-surface object-cover"
      />
      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto">
          {images.map((img, i) => (
            <button
              key={img}
              type="button"
              onClick={() => setActive(i)}
              aria-label={`Photo ${i + 1} of ${images.length}`}
              aria-current={i === active}
              className={`h-16 w-16 shrink-0 overflow-hidden rounded-store border-2 transition ${
                i === active ? "border-store-primary" : "border-transparent opacity-70 hover:opacity-100"
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl(img, 128)} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
