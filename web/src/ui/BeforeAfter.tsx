import { useState } from 'react';
import { ViewerImage, viewerPhotoClass, viewerPhotoSize } from './viewer/ViewerImage';

interface BeforeAfterProps {
  before: string;
  after: string;
  beforeThumbnail?: string | null | undefined;
  afterThumbnail?: string | null | undefined;
  alt: string;
  width: number;
  height: number;
}

/**
 * So sánh trước/sau: bản sửa phủ lên ảnh gốc, kéo thanh để lộ dần.
 * Dùng input range nên kéo bằng chuột, chạm và phím mũi tên đều được.
 */
export function BeforeAfter({ before, after, beforeThumbnail, afterThumbnail, alt, width, height }: BeforeAfterProps) {
  const [split, setSplit] = useState(50);
  return (
    <div className="relative min-w-0 select-none" style={viewerPhotoSize(width, height)}>
      <ViewerImage
        src={before}
        thumbnail={beforeThumbnail}
        alt={`${alt} (ảnh gốc)`}
        width={width}
        height={height}
        className={viewerPhotoClass}
      />
      <div className="absolute inset-0" style={{ clipPath: `inset(0 0 0 ${split}%)` }}>
        <ViewerImage src={after} thumbnail={afterThumbnail} alt={`${alt} (bản chỉnh sửa)`} className="block h-full w-full rounded-photo object-contain" />
      </div>
      <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${split}%` }} />
      <span className="pointer-events-none absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">Trước</span>
      <span className="pointer-events-none absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">Sau</span>
      <input
        type="range"
        min={0}
        max={100}
        value={split}
        onChange={(e) => setSplit(Number(e.target.value))}
        aria-label="Kéo để so sánh ảnh gốc và bản chỉnh sửa"
        className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}
