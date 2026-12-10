import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import {
  createAlbumRequestSchema,
  defaultStorageExpiry,
  templateSelectionDeadline,
  type AlbumTemplate,
  updateAlbumRequestSchema,
  type AlbumDetail,
  type UpdateAlbumRequest,
} from '@trap-anh/shared';
import { albumKey, albumsKey, nextAlbumCodeKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { notificationsKey } from '../api/notifications';
import { showAlbumFolders } from '../album-folders';
import { btn, input } from '../ui/button';
import { fieldErrors } from '../ui/form';
import { useToast } from '../ui/toast';
import { CheckIcon, ChevronLeftIcon, CopyIcon, EyeIcon, EyeOffIcon } from '../ui/icons';
import { DatePicker } from '../ui/DatePicker';
import { Field } from './AuthPages';
import { isStorageLocked } from './status';
import { AlbumPackagePicker } from './AlbumTemplates';
import { folderNamesFromText } from './album-template-fields';

type PinMode = 'keep' | 'set' | 'remove';

interface FormState {
  code: string;
  title: string;
  folderNames: string;
  selectionDays: number | undefined;
  quota: string | undefined;
  selectionDeadline: string | null;
  storageExpiresAt: string | null;
  allowDownload: boolean;
  pinMode: PinMode;
  pin: string;
}

function initialState(album?: AlbumDetail, suggestedCode = ''): FormState {
  return {
    code: album?.code ?? suggestedCode,
    title: album?.title ?? '',
    folderNames: '',
    selectionDays: undefined,
    quota: album ? undefined : '',
    selectionDeadline: album ? album.selectionDeadline : null,
    // Album mới: điền sẵn hạn lưu trữ mặc định để studio thấy và sửa được, thay vì để server tự đặt ngầm.
    storageExpiresAt: album ? album.storageExpiresAt : defaultStorageExpiry(new Date()).toISOString(),
    allowDownload: album?.allowDownload ?? true,
    pinMode: album ? 'keep' : 'set',
    pin: '',
  };
}

function toBody(f: FormState) {
  return {
    code: f.code,
    title: f.title,
    // Ô quota trống = không giới hạn; để số lẻ/âm cho schema báo lỗi thay vì tự làm tròn.
    ...(f.quota === undefined ? {} : { quota: f.quota.trim() === '' ? null : Number(f.quota) }),
    selectionDeadline: f.selectionDeadline,
    storageExpiresAt: f.storageExpiresAt,
    allowDownload: f.allowDownload,
  };
}

export function NewAlbumPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  // Mã gợi ý chỉ để điền sẵn: lấy mới mỗi lần mở form, lỗi thì để studio tự nhập.
  const nextCode = useQuery({
    queryKey: nextAlbumCodeKey,
    queryFn: ({ signal }) => studioApi.nextAlbumCode(signal),
    gcTime: 0,
    retry: false,
  });
  const create = useMutation({
    mutationFn: studioApi.createAlbum,
    onSuccess: async (album) => {
      await qc.invalidateQueries({ queryKey: albumsKey });
      qc.setQueryData(albumKey(album.id), album);
      void navigate(`/studio/albums/${album.id}?tab=upload`);
    },
  });
  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <Link to="/studio" className="inline-flex items-center gap-1 text-sm font-medium text-neutral-500 transition hover:text-neutral-900">
        <ChevronLeftIcon width={16} height={16} /> Danh sách album
      </Link>
      <h1 className="mb-6 mt-3 text-3xl font-semibold tracking-tight">Tạo album</h1>
      <div className="rounded-panel bg-white p-6 shadow-sm ring-1 ring-neutral-900/5">
        {nextCode.isPending ? (
          <p className="text-sm text-neutral-500">Đang chuẩn bị…</p>
        ) : (
          <AlbumFormFields
            suggestedCode={nextCode.data?.code ?? ''}
            submitLabel="Tạo album"
            pending={create.isPending}
            serverError={create.isError ? errorMessage(create.error) : null}
            onSubmit={(f, setErrors) => {
              const parsed = createAlbumRequestSchema.safeParse({
                ...toBody(f),
                selectionDeadline: f.selectionDays === undefined ? f.selectionDeadline : templateSelectionDeadline(new Date(), f.selectionDays),
                selectionDays: f.selectionDays,
                folderNames: folderNamesFromText(f.folderNames),
                pin: f.pin.trim() || null,
              });
              if (!parsed.success) return setErrors(fieldErrors(parsed.error.issues));
              create.mutate(parsed.data);
            }}
          />
        )}
      </div>
    </main>
  );
}

export function EditAlbumForm({ album }: { album: AlbumDetail }) {
  const qc = useQueryClient();
  const toast = useToast();
  const update = useMutation({
    mutationFn: (body: UpdateAlbumRequest) => studioApi.updateAlbum(album.id, body),
    onSuccess: async (saved) => {
      qc.setQueryData(albumKey(album.id), saved);
      await Promise.all([
        qc.invalidateQueries({ queryKey: albumsKey }),
        qc.invalidateQueries({ queryKey: notificationsKey }),
      ]);
      toast('Đã lưu cài đặt album');
    },
  });
  return (
    <AlbumFormFields
      album={album}
      submitLabel="Lưu thay đổi"
      pending={update.isPending}
      serverError={update.isError ? errorMessage(update.error) : null}
      onSubmit={(f, setErrors) => {
        const pin = f.pinMode === 'keep' ? {} : { pin: f.pinMode === 'remove' ? null : f.pin.trim() };
        const body: UpdateAlbumRequest = { ...toBody(f), ...pin };
        if (isStorageLocked(album)) delete body.storageExpiresAt;
        const parsed = updateAlbumRequestSchema.safeParse(body);
        if (!parsed.success) return setErrors(fieldErrors(parsed.error.issues));
        update.mutate(parsed.data);
      }}
    />
  );
}

interface FieldsProps {
  album?: AlbumDetail;
  suggestedCode?: string;
  submitLabel: string;
  pending: boolean;
  serverError: string | null;
  onSubmit: (form: FormState, setErrors: (e: Record<string, string>) => void) => void;
}

function AlbumFormFields({ album, suggestedCode, submitLabel, pending, serverError, onSubmit }: FieldsProps) {
  const [form, setForm] = useState(() => initialState(album, suggestedCode));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const titleInput = useRef<HTMLInputElement>(null);
  const [titleFocusRequest, setTitleFocusRequest] = useState(0);
  const isNewAlbum = !album;

  useEffect(() => {
    // Focus after the package dialog has closed and restored its previous focus.
    if (isNewAlbum) titleInput.current?.focus();
  }, [isNewAlbum, titleFocusRequest]);

  const storageLocked = album && isStorageLocked(album);
  const set =
    <K extends keyof FormState>(key: K) =>
    (value: FormState[K]) =>
      setForm((f) => ({ ...f, [key]: value }));

  function applyTemplate(template: AlbumTemplate) {
    setForm((current) => ({
      ...current,
      quota: template.quota?.toString() ?? '',
      selectionDeadline: templateSelectionDeadline(new Date(), template.selectionDays),
      selectionDays: template.selectionDays ?? undefined,
      folderNames: template.folderNames.join('\n'),
    }));
    setErrors({});
    setTitleFocusRequest((request) => request + 1);
  }

  return (
    <>
      {!album && <AlbumPackagePicker onApply={applyTemplate} />}
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          setErrors({});
          onSubmit(form, setErrors);
        }}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Mã album" error={errors.code} hint={album ? 'Mã nội bộ, khách không thấy' : 'Tự tạo theo ngày, sửa được. Khách không thấy'}>
            <input className={input} value={form.code} onChange={(e) => set('code')(e.target.value)} placeholder="261205-001" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Tên album (khách thấy)" error={errors.title}>
              <input ref={titleInput} className={input} value={form.title} onChange={(e) => set('title')(e.target.value)} placeholder="Cưới Trang & Tín" />
            </Field>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Số ảnh được chọn" error={errors.quota} hint="Để trống = không giới hạn">
            <input
              className={input}
              type="number"
              inputMode="numeric"
              min={1}
              value={form.quota ?? album?.quota?.toString() ?? ''}
              onChange={(e) => set('quota')(e.target.value)}
            />
          </Field>
          <DatePicker
            label="Hạn chọn ảnh"
            value={form.selectionDeadline}
            onChange={(selectionDeadline) => setForm((f) => ({ ...f, selectionDeadline, selectionDays: undefined }))}
            error={errors.selectionDeadline}
            hint="Hết ngày này khách không chọn được nữa"
            placeholder="Không giới hạn"
          />
          <DatePicker
            key={storageLocked ? 'locked' : 'editable'}
            label="Hạn lưu trữ"
            value={storageLocked ? album.storageExpiresAt : form.storageExpiresAt}
            onChange={set('storageExpiresAt')}
            error={errors.storageExpiresAt}
            disabled={storageLocked ?? false}
            hint={storageLocked ? 'Album đã bắt đầu dọn ảnh' : album ? 'Sau hạn này khách không mở được album' : 'Mặc định 6 tháng kể từ hôm nay'}
            placeholder="Không hết hạn"
          />
        </div>

        {!album && showAlbumFolders && (
          <Field label="Thư mục ảnh" error={errors.folderNames} hint="Mỗi tên một dòng. Để trống sẽ tạo thư mục Ảnh.">
            <textarea className={input} rows={2} value={form.folderNames} onChange={(e) => set('folderNames')(e.target.value)} />
          </Field>
        )}

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-neutral-700">Mã PIN mở album</legend>
          {album?.hasPin && <CurrentPin pin={album.pin} />}
          {album && (
            <div className="flex flex-wrap gap-3 text-sm">
              {(
                [
                  ['keep', album.hasPin ? 'Giữ PIN hiện tại' : 'Không đặt PIN'],
                  ['set', album.hasPin ? 'Đổi PIN' : 'Đặt PIN'],
                  ...(album.hasPin ? ([['remove', 'Bỏ PIN']] as const) : []),
                ] as const
              ).map(([mode, label]) => (
                <label key={mode} className="flex items-center gap-2">
                  <input className="h-4 w-4 accent-primary" type="radio" name="pinMode" checked={form.pinMode === mode} onChange={() => set('pinMode')(mode)} />
                  {label}
                </label>
              ))}
            </div>
          )}
          {form.pinMode === 'set' && (
            <Field
              label={album ? 'PIN mới' : 'PIN (không bắt buộc)'}
              error={errors.pin}
              hint={album ? 'Khách đang mở album sẽ phải nhập PIN mới' : '4–6 chữ số. Để trống nếu ai có link cũng xem được'}
            >
              <input
                className={`${input} max-w-40 tracking-widest`}
                inputMode="numeric"
                autoComplete="off"
                value={form.pin}
                onChange={(e) => set('pin')(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </Field>
          )}
        </fieldset>

        <label className="flex items-center gap-2.5 text-sm text-neutral-800">
          <input className="h-4 w-4 accent-primary" type="checkbox" checked={form.allowDownload} onChange={(e) => set('allowDownload')(e.target.checked)} />
          Cho khách tải ảnh về
        </label>

        {(errors._form ?? serverError) && (
          <p role="alert" className="text-sm text-red-600">
            {errors._form ?? serverError}
          </p>
        )}
        <div>
          <button type="submit" className={btn.primary} disabled={pending}>
            <CheckIcon width={16} height={16} /> {pending ? 'Đang lưu…' : submitLabel}
          </button>
        </div>
      </form>
    </>
  );
}

function CurrentPin({ pin }: { pin: string | null }) {
  const toast = useToast();
  const [shown, setShown] = useState(false);
  if (pin === null) {
    return (
      <p className="text-sm text-neutral-500">
        PIN đặt trước đây chưa được lưu để xem lại. Chọn <span className="font-medium text-neutral-700">Đổi PIN</span> để đặt lại và xem được.
      </p>
    );
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pin);
      toast('Đã copy PIN');
    } catch {
      toast('Trình duyệt chặn copy. Hãy copy PIN thủ công.', 'error');
    }
  };
  const iconBtn = 'rounded-button p-2 text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900';
  return (
    <div className="flex items-center gap-1 text-sm">
      <span className="text-neutral-500">PIN hiện tại:</span>
      <span className="min-w-16 rounded-field bg-neutral-100 px-2.5 py-1 font-mono text-base tracking-[0.3em] text-neutral-900">
        {shown ? pin : '•'.repeat(pin.length)}
      </span>
      <button type="button" className={iconBtn} aria-label={shown ? 'Ẩn PIN' : 'Hiện PIN'} onClick={() => setShown(!shown)}>
        {shown ? <EyeOffIcon width={18} height={18} /> : <EyeIcon width={18} height={18} />}
      </button>
      <button type="button" className={iconBtn} aria-label="Copy PIN" onClick={() => void copy()}>
        <CopyIcon width={18} height={18} />
      </button>
    </div>
  );
}
