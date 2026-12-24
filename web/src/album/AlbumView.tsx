import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { PublicAlbum } from '@trap-anh/shared';
import { Dialog } from '../ui/Dialog';
import { uiGuidesEnabled } from '../ui/feature-flags';
import { btn } from '../ui/button';
import { overQuotaBy } from './album-cache';
import { AlbumHeader } from './AlbumHeader';
import { AlbumGuide, hasSeenAlbumGuide, rememberAlbumGuide } from './AlbumGuide';
import { AlbumDownloadDialog } from './AlbumDownloadDialog';
import { AlbumDownloadReminder, rememberDownloadReminder, shouldShowDownloadReminder } from './AlbumDownloadReminder';
import { AlbumEmailSignup } from './AlbumEmailSignup';
import { FilterBar } from './FilterBar';
import { Lightbox } from './Lightbox';
import { NameForm } from './NameForm';
import { PhotoGrid } from './PhotoGrid';
import { hasSeenPhotoGuide, rememberPhotoGuide } from './PhotoGuide';
import { QuotaBar } from './QuotaBar';
import { StatusBanner } from './StatusBanner';
import { StudioFooter } from './StudioFooter';
import { useBrandColor } from '../ui/brand';
import { applyPhotoQuery, DEFAULT_QUERY, type PhotoQuery } from './photo-filters';
import { useAlbumActions } from './use-album-actions';

export function AlbumView({ token, album }: { token: string; album: PublicAlbum }) {
  const [query, setQuery] = useState<PhotoQuery>(DEFAULT_QUERY);
  const [renaming, setRenaming] = useState(false);
  const guidesEnabled = uiGuidesEnabled();
  const [guidePending, setGuidePending] = useState(() => guidesEnabled && !hasSeenAlbumGuide());
  const [photoGuidePending, setPhotoGuidePending] = useState(() => guidesEnabled && !hasSeenPhotoGuide());
  const albumRef = useRef<HTMLElement>(null);
  const [downloadDialog, setDownloadDialog] = useState<'reminder' | 'options' | null>(
    () => guidesEnabled && album.allowDownload && shouldShowDownloadReminder(token) ? 'reminder' : null,
  );
  const [params, setParams] = useSearchParams();
  // Thứ tự ảnh khi mở lightbox được giữ cố định: lọc "Chưa chọn" rồi bấm chọn thì ảnh không biến mất giữa chừng.
  const [lightboxOrder, setLightboxOrder] = useState<string[] | null>(null);
  const actions = useAlbumActions(token, album);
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
    setParams((p) => {
      p.delete('photo');
      p.delete('comment');
      return p;
    });
  };

  const openPhotoExists = openPhotoId !== null && album.photos.some((p) => p.id === openPhotoId);
  const activeDownloadDialog = album.allowDownload ? downloadDialog : null;
  const guideOpen = guidesEnabled && guidePending && !activeDownloadDialog && !openPhotoExists;
  const closeGuide = () => {
    rememberAlbumGuide();
    setGuidePending(false);
    requestAnimationFrame(() => albumRef.current?.querySelector<HTMLElement>('[data-album-guide-trigger]')?.focus({ preventScroll: true }));
  };
  const dismissDownloadReminder = (next: 'options' | null) => {
    rememberDownloadReminder(token);
    setDownloadDialog(next);
  };

  return (
    <div className="min-h-dvh bg-surface">
      <main ref={albumRef} inert={guideOpen} className="mx-auto max-w-7xl">
        <AlbumHeader
          token={token}
          album={album}
          onRename={() => setRenaming(true)}
          onSubmit={actions.requestSubmit}
          onRemindDownload={guidesEnabled ? () => setDownloadDialog('reminder') : undefined}
          onDownload={() => setDownloadDialog('options')}
          onGuide={guidesEnabled ? () => setGuidePending(true) : undefined}
          overQuota={overQuotaBy(album)}
        />
        <StatusBanner album={album} />
        {album.emailNotificationsEnabled && <AlbumEmailSignup token={token} chooser={album.me} />}
        <FilterBar album={album} query={query} onChange={setQuery} visibleCount={visible.length} />
        <PhotoGrid token={token} album={album} photos={visible} onOpen={openPhoto} onTogglePick={actions.togglePick} />
        {album.closedReason !== 'view-only' && (
          <QuotaBar
            token={token}
            album={album}
            onSubmit={actions.requestSubmit}
            confirming={actions.confirmSubmit}
            picking={actions.picking}
            printing={actions.printing}
            submitting={actions.submitting}
            onConfirm={actions.submit}
            onCancel={actions.cancelSubmit}
          />
        )}
      </main>
      <div inert={guideOpen}><StudioFooter studio={album.studio} /></div>

      {guideOpen && <AlbumGuide album={album} albumRef={albumRef} onClose={closeGuide} />}

      {openPhotoExists && !activeDownloadDialog && (
        <Lightbox
          token={token}
          album={album}
          order={order}
          photoId={openPhotoId}
          focusCommentId={focusCommentId}
          onNavigate={showPhoto}
          onClose={closePhoto}
          onTogglePick={actions.togglePick}
          picking={actions.picking}
          onMarkPrint={actions.markPrint}
          printing={actions.printing}
          onNeedName={actions.askName}
          guideEnabled={guidesEnabled && photoGuidePending && !actions.needsName}
          onOpenGuide={() => setPhotoGuidePending(true)}
          onCloseGuide={() => {
            rememberPhotoGuide();
            setPhotoGuidePending(false);
          }}
        />
      )}

      <AlbumDownloadReminder
        album={album}
        open={guidesEnabled && activeDownloadDialog === 'reminder'}
        onClose={() => dismissDownloadReminder(null)}
        onDownload={() => dismissDownloadReminder('options')}
      />
      <AlbumDownloadDialog
        token={token}
        album={album}
        open={activeDownloadDialog === 'options'}
        onClose={() => setDownloadDialog(null)}
      />

      <Dialog open={actions.needsName} title="Bạn là ai trong nhà?" onClose={actions.cancelJoin}>
        <p className="mb-3 text-sm text-neutral-600">
          Nhập tên để cả nhà biết ai đã chọn ảnh nào. Tên chỉ hiện trong album này.
        </p>
        <NameForm
          token={token}
          mode="join"
          submitLabel="Tiếp tục"
          onDone={actions.resumeAfterJoin}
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
