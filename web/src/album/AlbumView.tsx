import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { PublicAlbum } from '@trap-anh/shared';
import { Dialog } from '../ui/Dialog';
import { btn } from '../ui/button';
import { overQuotaBy } from './album-cache';
import { AlbumHeader } from './AlbumHeader';
import { AlbumEmailSignup } from './AlbumEmailSignup';
import { FilterBar } from './FilterBar';
import { Lightbox } from './Lightbox';
import { NameForm } from './NameForm';
import { PhotoGrid } from './PhotoGrid';
import { QuotaBar } from './QuotaBar';
import { StatusBanner } from './StatusBanner';
import { StudioFooter } from './StudioFooter';
import { useBrandColor } from '../ui/brand';
import { WelcomeDialog, useWelcome } from './WelcomeDialog';
import { applyPhotoQuery, DEFAULT_QUERY, type PhotoQuery } from './photo-filters';
import { useAlbumActions } from './use-album-actions';

export function AlbumView({ token, album }: { token: string; album: PublicAlbum }) {
  const [query, setQuery] = useState<PhotoQuery>(DEFAULT_QUERY);
  const [renaming, setRenaming] = useState(false);
  const [params, setParams] = useSearchParams();
  // Thứ tự ảnh khi mở lightbox được giữ cố định: lọc "Chưa chọn" rồi bấm chọn thì ảnh không biến mất giữa chừng.
  const [lightboxOrder, setLightboxOrder] = useState<string[] | null>(null);
  const actions = useAlbumActions(token, album);
  const welcome = useWelcome(token, album);
  useBrandColor(album.studio.primaryColor);

  const meId = album.me?.id ?? null;
  const visible = useMemo(() => applyPhotoQuery(album.photos, query, meId), [album.photos, query, meId]);
  const openPhotoId = params.get('photo');
  const focusCommentId = params.get('comment');
  const order = useMemo(() => {
    if (lightboxOrder) return lightboxOrder;
    const ids = visible.map((p) => p.id);
    // Mở thẳng từ link có ?photo= mà ảnh đó không nằm trong bộ lọc hiện tại: duyệt trên toàn album.
    return openPhotoId && !ids.includes(openPhotoId)
      ? applyPhotoQuery(album.photos, DEFAULT_QUERY, meId).map((p) => p.id)
      : ids;
  }, [lightboxOrder, visible, openPhotoId, album.photos, meId]);

  const openPhoto = (photoId: string) => {
    setLightboxOrder(visible.map((p) => p.id));
    setParams((p) => {
      p.set('photo', photoId);
      p.delete('comment');
      return p;
    });
  };
  const showPhoto = (photoId: string) =>
    setParams(
      (p) => {
        p.set('photo', photoId);
        p.delete('comment');
        return p;
      },
      { replace: true },
    );
  const closePhoto = () => {
    setLightboxOrder(null);
    if (focusCommentId) welcome.dismiss();
    setParams((p) => {
      p.delete('photo');
      p.delete('comment');
      return p;
    });
  };

  const proofs = album.photos.filter((photo) => photo.proofReview);
  const pendingProofs = proofs.filter((photo) => photo.proofReview?.state === 'PENDING');
  const openProofs = (id: string) => {
    setLightboxOrder(proofs.map((photo) => photo.id));
    showPhoto(id);
  };
  const firstProof = pendingProofs[0] ?? proofs[0];
  const openPhotoExists = openPhotoId !== null && album.photos.some((p) => p.id === openPhotoId);

  return (
    <div className="min-h-dvh bg-white pb-28">
      <AlbumHeader
        token={token}
        album={album}
        onRename={() => setRenaming(true)}
        onSubmit={actions.requestSubmit}
        overQuota={overQuotaBy(album)}
      />
      <StatusBanner album={album} />
      {firstProof && (
        <div className="mx-auto mt-3 flex max-w-4xl flex-wrap items-center justify-between gap-2 rounded-panel bg-neutral-100 px-4 py-3">
          <p className="text-sm font-medium">
            {pendingProofs.length > 0 ? `${pendingProofs.length} bản chỉnh đang chờ duyệt` : 'Đã phản hồi các bản chỉnh'}
          </p>
          <button type="button" className={btn.primary} onClick={() => openProofs(firstProof.id)}>
            Xem bản chỉnh
          </button>
        </div>
      )}
      {album.emailNotificationsEnabled && <AlbumEmailSignup token={token} chooser={album.me} />}
      <FilterBar album={album} query={query} onChange={setQuery} visibleCount={visible.length} />
      <PhotoGrid token={token} album={album} photos={visible} onOpen={openPhoto} onTogglePick={actions.togglePick} />
      <StudioFooter studio={album.studio} />
      <QuotaBar
        token={token}
        album={album}
        onSubmit={actions.requestSubmit}
        confirming={actions.confirmSubmit}
        submitting={actions.submitting}
        onConfirm={actions.submit}
        onCancel={actions.cancelSubmit}
      />

      {openPhotoExists && (
        <Lightbox
          token={token}
          album={album}
          order={order}
          photoId={openPhotoId}
          focusCommentId={focusCommentId}
          onNavigate={showPhoto}
          onClose={closePhoto}
          onTogglePick={actions.togglePick}
          onNeedName={actions.askName}
        />
      )}

      <WelcomeDialog
        token={token}
        album={album}
        state={{ ...welcome, open: welcome.open && !(openPhotoExists && focusCommentId) }}
      />

      <Dialog open={actions.needsName} title="Bạn là ai trong nhà?" onClose={actions.cancelJoin}>
        <p className="mb-3 text-sm text-neutral-600">
          Nhập tên để cả nhà biết ai đã chọn ảnh nào. Tên chỉ hiện trong album này.
        </p>
        <NameForm
          token={token}
          mode="join"
          submitLabel="Tiếp tục"
          onDone={() => {
            welcome.dismiss();
            actions.resumeAfterJoin();
          }}
          secondary={
            <button type="button" className={btn.secondary} onClick={actions.cancelJoin}>
              Để sau
            </button>
          }
        />
      </Dialog>

      <Dialog open={renaming} title="Đổi tên hiển thị" onClose={() => setRenaming(false)}>
        <NameForm
          token={token}
          mode="rename"
          initialName={album.me?.displayName ?? ''}
          submitLabel="Lưu"
          onDone={() => setRenaming(false)}
          secondary={
            <button type="button" className={btn.secondary} onClick={() => setRenaming(false)}>
              Huỷ
            </button>
          }
        />
      </Dialog>
    </div>
  );
}
