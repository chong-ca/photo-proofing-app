import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  presignLogoRequestSchema,
  TAG_PRESETS_MAX,
  tagPresetsSchema,
  updateStudioRequestSchema,
  type PresignLogoRequest,
  type StudioSettings,
} from '@trap-anh/shared';
import { meKey, settingsKey, studioApi, tagPresetsKey } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { fieldErrors } from '../ui/form';
import { useToast } from '../ui/toast';
import { DEFAULT_PRIMARY, isTooLight, onPrimaryColor, PRIMARY_PRESETS } from '../ui/brand';
import { CheckIcon, ChevronDownIcon, PlusIcon, TrashIcon, UploadIcon, WarningIcon } from '../ui/icons';
import { StudioAlbumPackages } from './AlbumTemplates';
import { Field } from './AuthPages';

export function SettingsPage() {
  const settings = useQuery({ queryKey: settingsKey, queryFn: ({ signal }) => studioApi.settings(signal) });
  const tags = useQuery({ queryKey: tagPresetsKey, queryFn: ({ signal }) => studioApi.tagPresets(signal) });
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">Cài đặt</h1>
      <section className="rounded-panel bg-white p-6 shadow-sm ring-1 ring-neutral-900/5">
        <h2 className="mb-4 text-lg font-semibold tracking-tight">Thông tin studio</h2>
        {settings.data ? (
          <div className="flex flex-col gap-6">
            <LogoEditor logoUrl={settings.data.logoUrl} />
            <StudioForm settings={settings.data} />
          </div>
        ) : (
          <p className="text-sm text-neutral-500">Đang tải…</p>
        )}
      </section>
      <StudioAlbumPackages />
      <section className="rounded-panel bg-white p-6 shadow-sm ring-1 ring-neutral-900/5">
        <h2 className="mb-1 text-lg font-semibold tracking-tight">Tag góp ý nhanh</h2>
        <p className="mb-4 text-sm text-neutral-500">Khách bấm chọn tag khi góp ý một ảnh, đỡ phải gõ. Thứ tự ở đây là thứ tự khách thấy.</p>
        {tags.data ? <TagEditor initial={tags.data.labels} /> : <p className="text-sm text-neutral-500">Đang tải…</p>}
      </section>
    </main>
  );
}

function StudioForm({ settings }: { settings: StudioSettings }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState({
    name: settings.name,
    phone: settings.phone ?? '',
    address: settings.address ?? '',
    website: settings.website ?? '',
    email: settings.email ?? '',
  });
  const [color, setColor] = useState<string | null>(settings.primaryColor);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const save = useMutation({
    mutationFn: studioApi.updateSettings,
    onSuccess: async (saved) => {
      qc.setQueryData(settingsKey, saved);
      // Website được chuẩn hoá ở server (thêm https://): hiện lại đúng giá trị đã lưu.
      setForm((f) => ({ ...f, website: saved.website ?? '' }));
      await qc.invalidateQueries({ queryKey: meKey });
      toast('Đã lưu thông tin studio');
    },
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = updateStudioRequestSchema.safeParse({ ...form, primaryColor: color });
        setErrors(parsed.success ? {} : fieldErrors(parsed.error.issues));
        if (parsed.success) save.mutate(parsed.data);
      }}
    >
      <Field label="Tên studio (khách thấy)" error={errors.name}>
        <input className={input} value={form.name} onChange={set('name')} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Số điện thoại liên hệ" error={errors.phone} hint="Hiện cho khách ở cuối album và khi album bị khoá.">
          <input className={input} type="tel" value={form.phone} onChange={set('phone')} placeholder="0901 234 567" />
        </Field>
        <Field label="Email liên hệ" error={errors.email}>
          <input className={input} type="email" value={form.email} onChange={set('email')} placeholder="lienhe@studio.vn" />
        </Field>
      </div>
      <Field label="Địa chỉ" error={errors.address}>
        <input className={input} value={form.address} onChange={set('address')} placeholder="12 Lê Lợi, Quận 1, TP.HCM" />
      </Field>
      <Field label="Website" error={errors.website} hint="Để trống mục nào thì khách không thấy mục đó.">
        <input className={input} type="url" inputMode="url" value={form.website} onChange={set('website')} placeholder="studio.vn" />
      </Field>
      <ColorPicker value={color} onChange={setColor} error={errors.primaryColor} />
      {save.isError && (
        <p role="alert" className="text-sm text-red-600">
          {errorMessage(save.error)}
        </p>
      )}
      <div>
        <button type="submit" className={btn.primary} disabled={save.isPending}>
          <CheckIcon width={16} height={16} /> Lưu
        </button>
      </div>
    </form>
  );
}

function ColorPicker({ value, onChange, error }: { value: string | null; onChange: (hex: string | null) => void; error?: string | undefined }) {
  const current = value ?? DEFAULT_PRIMARY;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium text-neutral-700">Màu chủ đạo</legend>
      <p className="-mt-1 text-xs text-neutral-500">Dùng cho nút và điểm nhấn ở trang quản lý và trang album của khách.</p>
      <div className="flex flex-wrap items-center gap-2">
        {PRIMARY_PRESETS.map((p) => (
          <button
            key={p.hex}
            type="button"
            aria-label={p.name}
            aria-pressed={current === p.hex}
            title={p.name}
            className={`h-8 w-8 rounded-full ring-offset-2 transition ${current === p.hex ? 'ring-2 ring-neutral-900' : 'hover:scale-110'}`}
            style={{ backgroundColor: p.hex }}
            onClick={() => onChange(p.hex === DEFAULT_PRIMARY ? null : p.hex)}
          />
        ))}
        <label className="flex items-center gap-2 rounded-field bg-neutral-100 py-1 pl-1 pr-3 text-sm text-neutral-700">
          <input
            type="color"
            aria-label="Màu tuỳ chọn"
            className="h-7 w-7 cursor-pointer rounded-full border-0 bg-transparent p-0"
            value={current}
            onChange={(e) => onChange(e.target.value.toLowerCase())}
          />
          <span className="font-mono text-xs uppercase">{current}</span>
        </label>
      </div>
      {isTooLight(current) && (
        <p role="status" className="flex items-center gap-1.5 text-xs text-amber-700">
          <WarningIcon width={14} height={14} /> Màu này khá nhạt, nút và chữ trên nền trắng sẽ khó nhìn.
        </p>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      <div className="flex items-center gap-3 rounded-panel bg-neutral-50 p-3 text-sm text-neutral-500">
        Xem trước:
        <span
          className="inline-flex items-center rounded-button px-4 py-1.5 font-semibold"
          style={{ backgroundColor: current, color: onPrimaryColor(current) }}
        >
          Chốt danh sách
        </span>
      </div>
    </fieldset>
  );
}

function LogoEditor({ logoUrl }: { logoUrl: string | null }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const onSaved = (saved: StudioSettings) => {
    qc.setQueryData(settingsKey, saved);
    setError(null);
  };
  const upload = useMutation({
    mutationFn: async ({ file, request }: { file: File; request: PresignLogoRequest }) => {
      const { key, url } = await studioApi.presignLogo(request);
      const put = await fetch(url, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
      if (!put.ok) throw new Error('Upload logo không thành công, thử lại nhé');
      return studioApi.setLogo(key);
    },
    onSuccess: (saved) => {
      onSaved(saved);
      toast('Đã cập nhật logo');
    },
    onError: (err) => setError(errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: studioApi.removeLogo,
    onSuccess: (saved) => {
      onSaved(saved);
      toast('Đã xoá logo');
    },
    onError: (err) => setError(errorMessage(err)),
  });
  const busy = upload.isPending || remove.isPending;
  return (
    <div className="flex items-center gap-4">
      <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-photo bg-neutral-100 ring-1 ring-neutral-900/5">
        {logoUrl ? <img src={logoUrl} alt="Logo studio" className="h-full w-full object-contain" /> : <span className="text-xs text-neutral-400">Chưa có logo</span>}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap gap-2">
          <label className={`${btn.secondary} ${busy ? 'pointer-events-none opacity-50' : ''}`}>
            <UploadIcon width={16} height={16} /> {upload.isPending ? 'Đang tải lên…' : logoUrl ? 'Đổi logo' : 'Tải logo lên'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                // Kiểm tra trước khi gọi server để báo đúng lý do (quá 2MB, sai định dạng).
                const request = presignLogoRequestSchema.safeParse({ contentType: file.type, sizeBytes: file.size });
                if (!request.success) return setError(request.error.issues[0]?.message ?? 'Logo không hợp lệ');
                upload.mutate({ file, request: request.data });
              }}
            />
          </label>
          {logoUrl && (
            <button type="button" className={btn.ghost} disabled={busy} onClick={() => remove.mutate()}>
              <TrashIcon width={16} height={16} /> Xoá logo
            </button>
          )}
        </div>
        <p className="text-xs text-neutral-500">PNG, JPG hoặc WebP, tối đa 2MB. Nên dùng ảnh vuông hoặc nền trong suốt.</p>
        {error && (
          <p role="alert" className="text-xs text-red-600">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function TagEditor({ initial }: { initial: string[] }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [labels, setLabels] = useState(initial);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: studioApi.saveTagPresets,
    onSuccess: (saved) => {
      qc.setQueryData(tagPresetsKey, saved);
      setLabels(saved.labels);
      toast('Đã lưu tag');
    },
    onError: (err) => setError(errorMessage(err)),
  });
  const move = (i: number, delta: number) =>
    setLabels((list) => {
      const next = [...list];
      const [item] = next.splice(i, 1);
      if (item !== undefined) next.splice(i + delta, 0, item);
      return next;
    });
  const dirty = labels.join('\n') !== initial.join('\n');

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-1">
        {labels.map((label, i) => (
          <li key={label} className="flex items-center gap-1 rounded-panel bg-neutral-50 py-1 pl-4 pr-1 text-sm">
            <span className="flex-1 font-medium">{label}</span>
            <button type="button" className={btn.ghost} aria-label={`Đưa ${label} lên`} disabled={i === 0} onClick={() => move(i, -1)}>
              <ChevronDownIcon width={16} height={16} className="rotate-180" />
            </button>
            <button
              type="button"
              className={btn.ghost}
              aria-label={`Đưa ${label} xuống`}
              disabled={i === labels.length - 1}
              onClick={() => move(i, 1)}
            >
              <ChevronDownIcon width={16} height={16} />
            </button>
            <button type="button" className={`${btn.ghost} text-red-600`} aria-label={`Xoá tag ${label}`} onClick={() => setLabels(labels.filter((l) => l !== label))}>
              <TrashIcon width={16} height={16} /> Xoá
            </button>
          </li>
        ))}
        {labels.length === 0 && <li className="text-sm text-neutral-500">Chưa có tag nào.</li>}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const parsed = tagPresetsSchema.safeParse({ labels: [...labels, draft] });
          if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Tag không hợp lệ');
          setError(null);
          setLabels(parsed.data.labels);
          setDraft('');
        }}
      >
        <input
          className={`${input} py-2`}
          placeholder="Ví dụ: Làm mịn da"
          aria-label="Tag mới"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={labels.length >= TAG_PRESETS_MAX}
        />
        <button type="submit" className={btn.secondary} disabled={!draft.trim()}>
          <PlusIcon width={16} height={16} /> Thêm
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div>
        <button type="button" className={btn.primary} disabled={!dirty || save.isPending} onClick={() => save.mutate(labels)}>
          <CheckIcon width={16} height={16} /> Lưu danh sách tag
        </button>
      </div>
    </div>
  );
}
