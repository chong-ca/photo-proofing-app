import { useState, type CSSProperties, type SyntheticEvent } from 'react';

interface ViewerImageProps {
  src: string;
  zoomSrc?: string | undefined;
  thumbnail?: string | null | undefined;
  alt: string;
  width?: number | undefined;
  height?: number | undefined;
  className: string;
}

export const viewerPhotoClass = 'block h-full w-full max-h-(--viewer-photo-max-h) max-w-full rounded-photo object-contain';

export function viewerPhotoHeight(commentsOpen: boolean) {
  const fallback = commentsOpen
    ? '[--viewer-photo-max-h:calc(55dvh-7.5rem)] md:[--viewer-photo-max-h:calc(100dvh-8rem)]'
    : '[--viewer-photo-max-h:calc(100dvh-8rem)]';
  return `${fallback} supports-[height:1cqh]:[container-type:size] supports-[height:1cqh]:[--viewer-photo-max-h:100cqh]`;
}

export function viewerPhotoSize(width: number, height: number): CSSProperties | undefined {
  if (width <= 0 || height <= 0) return;
  // Khung có kích thước ngay cả khi preview chưa trả về kích thước nội tại.
  const ratio = width / height;
  return { aspectRatio: ratio, width: `min(100%, ${width}px, calc(var(--viewer-photo-max-h) * ${ratio}))` };
}

export function ViewerImage({ zoomSrc, ...props }: ViewerImageProps) {
  return (
    <>
      <ImageSource key={props.src} {...props} />
      {zoomSrc && zoomSrc !== props.src && (
        <ImageSource
          key={zoomSrc}
          src={zoomSrc}
          alt=""
          waitForDecode
          className="pointer-events-none absolute inset-0 h-full w-full rounded-photo object-contain"
        />
      )}
    </>
  );
}

interface ImageSourceProps extends Omit<ViewerImageProps, 'zoomSrc'> {
  waitForDecode?: boolean;
}

function ImageSource({ src, thumbnail, alt, width = 0, height = 0, className, waitForDecode }: ImageSourceProps) {
  const [ready, setReady] = useState(false);
  const showThumbnail = Boolean(thumbnail && thumbnail !== src && !ready);
  const hidden = (showThumbnail || waitForDecode) && !ready;

  const showPreview = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    if (!image.decode) {
      setReady(true);
      return;
    }
    void image.decode().then(() => setReady(true), () => undefined);
  };

  return (
    <>
      {showThumbnail && (
        <img
          src={thumbnail ?? undefined}
          alt=""
          data-testid="preview-placeholder"
          draggable={false}
          fetchPriority="high"
          className="absolute inset-0 h-full w-full select-none rounded-photo object-contain"
        />
      )}
      <img
        src={src}
        alt={alt}
        width={width > 0 ? width : undefined}
        height={height > 0 ? height : undefined}
        draggable={false}
        data-testid={waitForDecode ? 'zoom-preview' : undefined}
        fetchPriority="high"
        decoding="async"
        onLoad={hidden ? showPreview : undefined}
        className={`${className} ${hidden ? 'opacity-0' : 'opacity-100'}`}
      />
    </>
  );
}
