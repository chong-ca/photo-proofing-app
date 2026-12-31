import { useState, type CSSProperties, type SyntheticEvent } from 'react';

interface ViewerImageProps {
  src: string;
  fallbackSrc?: string | null | undefined;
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
      <ImageSource key={JSON.stringify([props.src, props.fallbackSrc])} {...props} />
      {zoomSrc && zoomSrc !== props.src && (
        <ImageSource
          key={zoomSrc}
          src={zoomSrc}
          fallbackSrc={props.fallbackSrc}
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

function ImageSource({ src, fallbackSrc, thumbnail, alt, width = 0, height = 0, className, waitForDecode }: ImageSourceProps) {
  const [ready, setReady] = useState(false);
  const [useFallback, setUseFallback] = useState(false);
  const activeSrc = useFallback && fallbackSrc ? fallbackSrc : src;
  const showThumbnail = Boolean(thumbnail && thumbnail !== activeSrc && !ready);
  const hidden = (showThumbnail || waitForDecode) && !ready;

  const showPreview = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    if (!image.decode) {
      setReady(true);
      return;
    }
    // Một số trình duyệt có thể từ chối decode dù ảnh đã load thành công.
    void image.decode().then(() => setReady(true), () => {
      if (image.complete && image.naturalWidth > 0) setReady(true);
    });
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
        src={activeSrc}
        alt={alt}
        width={width > 0 ? width : undefined}
        height={height > 0 ? height : undefined}
        draggable={false}
        data-testid={waitForDecode ? 'zoom-preview' : undefined}
        fetchPriority="high"
        decoding="async"
        onLoad={hidden ? showPreview : undefined}
        onError={() => {
          // Nếu bản mobile không còn trong kho hoặc tải lỗi, thử bản preview chuẩn một lần.
          if (!useFallback && fallbackSrc && fallbackSrc !== src) {
            setReady(false);
            setUseFallback(true);
          }
        }}
        className={`${className} ${hidden ? 'opacity-0' : 'opacity-100'}`}
      />
    </>
  );
}
