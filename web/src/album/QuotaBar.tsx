import { useState } from 'react';
import type { PublicAlbum } from '@trap-anh/shared';
import { btn } from '../ui/button';
import { HeartIcon, WarningIcon } from '../ui/icons';
import { hasPrintPicks, overQuotaBy } from './album-cache';
import { ExtraPhotosPrompt, QuotaNotice, extraPhotosNotice } from './ExtraPhotosPrompt';
import { SubmitAlbumDialog } from './SubmitAlbumDialog';

interface QuotaBarProps {
  token: string;
  album: PublicAlbum;
  onSubmit: () => void;
  confirming: boolean;
  picking: boolean;
  printing: boolean;
  submitting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function QuotaBar({ token, album, onSubmit, confirming, picking, printing, submitting, onConfirm, onCancel }: QuotaBarProps) {
  const [mineTrigger, setMineTrigger] = useState<'hover' | 'click' | null>(null);
  const requestNotice = extraPhotosNotice(album);
  const showMine = mineTrigger === 'click' || (mineTrigger === 'hover' && !requestNotice);
  const { quota, pickedCount } = album;
  const meId = album.me?.id;
  const mine = meId ? album.photos.filter((p) => p.pickedBy.includes(meId)).length : 0;
  const ratio = quota ? Math.min(1, pickedCount / quota) : 0;
  const over = overQuotaBy(album);
  // Nút Chốt ở góc chỉ hiện khi đã chọn đủ; muốn chốt sớm thì dùng nút Chốt ở thanh trên cùng.
  const ready = album.selectionOpen && (hasPrintPicks(album) || (quota === null ? pickedCount > 0 : pickedCount >= quota));
  const full = quota !== null && pickedCount === quota;

  return (
    <>
      <div className="pointer-events-none sticky bottom-0 z-30 ml-auto mr-4 flex w-fit max-w-[calc(100%-2rem)] flex-col items-end gap-2 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] *:pointer-events-auto">
        <ExtraPhotosPrompt token={token} album={album} notice={requestNotice} />
        {showMine && <QuotaNotice>{meId ? `Bạn đã chọn ${mine} ảnh` : 'Bạn chưa chọn ảnh nào'}</QuotaNotice>}
        <div
          data-album-guide="quota"
          className={`flex items-center gap-1 rounded-panel p-1 shadow-xl shadow-black/10 ring-1 backdrop-blur-xl ${
            over > 0 ? 'bg-amber-50/95 ring-amber-300' : 'bg-surface/90 ring-black/5'
          }`}
        >
          <button
            type="button"
            aria-label={`Đã chọn ${pickedCount}${quota !== null ? `/${quota}` : ''} ảnh. Xem số ảnh bạn đã chọn`}
            aria-expanded={showMine}
            onClick={() => setMineTrigger(showMine ? null : 'click')}
            onMouseEnter={() => {
              if (!requestNotice) setMineTrigger('hover');
            }}
            onMouseLeave={() => setMineTrigger(null)}
            onBlur={() => setMineTrigger(null)}
            className="flex items-center gap-2 rounded-button py-1 pl-1 pr-3 text-sm text-neutral-900"
          >
            <span className="relative flex h-8 w-8 items-center justify-center">
              {quota !== null && (
                <svg
                  viewBox="0 0 36 36"
                  className="absolute inset-0 -rotate-90"
                  aria-hidden="true"
                >
                  <circle cx="18" cy="18" r="15.5" fill="none" strokeWidth="3" className="stroke-neutral-200" />
                  <circle
                    cx="18"
                    cy="18"
                    r="15.5"
                    fill="none"
                    strokeWidth="3"
                    strokeLinecap="round"
                    pathLength={100}
                    strokeDasharray={`${ratio * 100} 100`}
                    className={`transition-[stroke-dasharray] duration-500 ${
                      over > 0 ? 'stroke-amber-500' : full ? 'stroke-emerald-500' : 'stroke-rose-500'
                    }`}
                  />
                </svg>
              )}
              {over > 0 ? (
                <WarningIcon width={16} height={16} className="text-amber-600" />
              ) : (
                <HeartIcon filled width={15} height={15} className="text-rose-500" />
              )}
            </span>
            <span aria-live="polite" className="tabular-nums">
              <span className="font-semibold">{pickedCount}</span>
              {quota !== null && <span className="text-neutral-400">/{quota}</span>}
              {over > 0 && <span className="ml-1.5 text-xs font-semibold text-amber-700">Vượt {over} ảnh</span>}
            </span>
          </button>
          {ready && (
            <button
              type="button"
              className={`${btn.primary} animate-sheet-in px-4 py-2`}
              onClick={onSubmit}
              disabled={over > 0}
              title={over > 0 ? `Bỏ bớt ${over} ảnh để chốt` : undefined}
            >
              Chốt
            </button>
          )}
          {!album.selectionOpen && (
            <span className="rounded-sm bg-neutral-100 px-3 py-1.5 text-xs font-medium text-neutral-500">
              {album.closedReason === 'submitted' ? 'Đã chốt' : 'Đã khoá'}
            </span>
          )}
        </div>
      </div>

      {confirming && (
        <SubmitAlbumDialog album={album} picking={picking} printing={printing} submitting={submitting}
          onConfirm={onConfirm} onCancel={onCancel} />
      )}
    </>
  );
}
