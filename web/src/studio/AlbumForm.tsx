import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import {
  createAlbumRequestSchema,
  updateAlbumRequestSchema,
  type AlbumDetail,
  type UpdateAlbumRequest,
} from '@proofing/shared';
import { albumKey, albumsKey, studioApi } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { fieldErrors, fromLocalInput, toLocalInput } from '../ui/form';
import { useToast } from '../ui/toast';
import { ChevronLeftIcon } from '../ui/icons';
import { Field } from './AuthPages';

type PinMode = 'keep' | 'set' | 'remove';

interface FormState {
  code: string;
  title: string;
  quota: string;
  selectionDeadline: string;
  storageExpiresAt: string;
  allowDownload: boolean;
  pinMode: PinMode;
  pin: string;
}

function initialState(album?: AlbumDetail): FormState {
  return {
    code: album?.code ?? '',
    title: album?.title ?? '',
    quota: album?.quota?.toString() ?? '',
    selectionDeadline: toLocalInput(album?.selectionDeadline ?? null),
    storageExpiresAt: toLocalInput(album?.storageExpiresAt ?? null),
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
    quota: f.quota.trim() === '' ? null : Number(f.quota),
    selectionDeadline: fromLocalInput(f.selectionDeadline),
    storageExpiresAt: fromLocalInput(f.storageExpiresAt),
    allowDownload: f.allowDownload,
  };
}

export function NewAlbumPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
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
      <div className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-neutral-900/5">
        <AlbumFormFields
          submitLabel="Tạo album"
          pending={create.isPending}
          serverError={create.isError ? errorMessage(create.error) : null}
          onSubmit={(f, setErrors) => {
            const parsed = createAlbumRequestSchema.safeParse({ ...toBody(f), pin: f.pin.trim() || null });
            if (!parsed.success) return setErrors(fieldErrors(parsed.error.issues));
            create.mutate(parsed.data);
          }}
        />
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
      await qc.invalidateQueries({ queryKey: albumsKey });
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
        const parsed = updateAlbumRequestSchema.safeParse({ ...toBody(f), ...pin });
        if (!parsed.success) return setErrors(fieldErrors(parsed.error.issues));
        update.mutate(parsed.data);
      }}
    />
  );
}

interface FieldsProps {
  album?: AlbumDetail;
  submitLabel: string;
  pending: boolean;
  serverError: string | null;
  onSubmit: (form: FormState, setErrors: (e: Record<string, string>) => void) => void;
}

function AlbumFormFields({ album, submitLabel, pending, serverError, onSubmit }: FieldsProps) {
  const [form, setForm] = useState(() => initialState(album));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set =
    <K extends keyof FormState>(key: K) =>
    (value: FormState[K]) =>
      setForm((f) => ({ ...f, [key]: value }));

  return (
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
        <Field label="Mã album" error={errors.code} hint="Mã nội bộ, khách không thấy">
          <input className={input} value={form.code} onChange={(e) => set('code')(e.target.value)} placeholder="DH-2026-001" />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Tên album (khách thấy)" error={errors.title}>
            <input className={input} value={form.title} onChange={(e) => set('title')(e.target.value)} placeholder="Cưới Trang & Tín" />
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
            value={form.quota}
            onChange={(e) => set('quota')(e.target.value)}
          />
        </Field>
        <Field label="Hạn chọn ảnh" error={errors.selectionDeadline}>
          <input className={input} type="datetime-local" value={form.selectionDeadline} onChange={(e) => set('selectionDeadline')(e.target.value)} />
        </Field>
        <Field label="Hạn lưu trữ" error={errors.storageExpiresAt} hint="Sau hạn này khách không mở được album">
          <input className={input} type="datetime-local" value={form.storageExpiresAt} onChange={(e) => set('storageExpiresAt')(e.target.value)} />
        </Field>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-neutral-700">Mã PIN mở album</legend>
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
                <input className="h-4 w-4 accent-neutral-900" type="radio" name="pinMode" checked={form.pinMode === mode} onChange={() => set('pinMode')(mode)} />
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
        <input className="h-4 w-4 accent-neutral-900" type="checkbox" checked={form.allowDownload} onChange={(e) => set('allowDownload')(e.target.checked)} />
        Cho khách tải ảnh về
      </label>

      {(errors._form ?? serverError) && (
        <p role="alert" className="text-sm text-red-600">
          {errors._form ?? serverError}
        </p>
      )}
      <div>
        <button type="submit" className={btn.primary} disabled={pending}>
          {pending ? 'Đang lưu…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
