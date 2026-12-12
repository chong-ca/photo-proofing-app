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
import { DEFAULT_PRIMARY, isTooLight, onPrimaryColor, PASTEL_PRESETS, PRIMARY_PRESETS } from '../ui/brand';
import { ChatIcon, CheckIcon, ChevronDownIcon, FolderIcon, ImageIcon, PlusIcon, TrashIcon, UndoIcon, UploadIcon, UserIcon, WarningIcon } from '../ui/icons';
import { AlbumThemePreview } from './AlbumThemePreview';
import { StudioAlbumPackages } from './AlbumTemplates';
import { Field } from './AuthPages';
import { SettingsSection } from './SettingsSection';

const settingsLinks = [
  { id: 'studio-profile', label: 'Thông tin studio', Icon: UserIcon },
  { id: 'studio-album-packages', label: 'Gói chụp', Icon: FolderIcon },
  { id: 'studio-feedback-tags', label: 'Tag góp ý', Icon: ChatIcon },
];

export function SettingsPage() {
  const settings = useQuery({ queryKey: settingsKey, queryFn: ({ signal }) => studioApi.settings(signal) });
  const tags = useQuery({ queryKey: tagPresetsKey, queryFn: ({ signal }) => studioApi.tagPresets(signal) });
  return (
    <main className="mx-auto max-w-7xl px-4 py-5 sm:py-8">
      <header className="relative isolate mb-5 overflow-hidden rounded-2xl border border-neutral-200/80 bg-linear-to-br from-surface via-surface to-primary-soft px-4 py-6 shadow-sm sm:mb-6 sm:px-8 sm:py-8">
        <div aria-hidden="true" className="pointer-events-none absolute -top-34 -right-12 -z-10 hidden size-72 rounded-full border border-primary/15 ring-16 ring-primary/5 md:block" />
        <h1 className="text-3xl font-semibold tracking-tight text-neutral-950 sm:text-4xl">Cài đặt Studio</h1>
        <p className="mt-2 text-sm leading-relaxed text-neutral-600">Quản lý thương hiệu, gói chụp và cách khách góp ý trên album.</p>
        <nav aria-label="Các mục cài đặt" className="mt-5 flex flex-wrap gap-2">
          {settingsLinks.map(({ id, label, Icon }) => (
            <a key={id} href={`#${id}`} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-neutral-200 bg-surface px-3.5 text-xs font-medium text-neutral-700 transition hover:border-primary/40 hover:bg-primary-soft hover:text-neutral-950 sm:text-sm">
              <Icon width={16} height={16} /> {label}
            </a>
          ))}
        </nav>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-6">
        <SettingsSection id="studio-profile" title="Thông tin studio" description="Logo, thông tin liên hệ và màu nhận diện trên album của khách." icon={<UserIcon width={20} height={20} />}>
          {settings.data ? (
            <div className="flex flex-col gap-6">
              <LogoEditor logoUrl={settings.data.logoUrl} />
              <StudioForm settings={settings.data} />
            </div>
          ) : (
            <SettingsStatus error={settings.error} onRetry={() => void settings.refetch()} />
          )}
        </SettingsSection>
        <div className="grid min-w-0 gap-5 lg:gap-6">
          <StudioAlbumPackages />
          <SettingsSection id="studio-feedback-tags" title="Tag góp ý nhanh" description="Tạo các tag để khách chọn khi góp ý ảnh. Tag hiển thị theo thứ tự bên dưới." icon={<ChatIcon width={20} height={20} />}>
            {tags.data ? <TagEditor labels={tags.data.labels} /> : <SettingsStatus error={tags.error} onRetry={() => void tags.refetch()} />}
          </SettingsSection>
        </div>
      </div>
    </main>
  );
}

function SettingsStatus({ error, onRetry }: { error: Error | null; onRetry: () => void }) {
  if (!error) return <p role="status" className="text-sm text-neutral-500">Đang tải…</p>;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-red-700" role="alert">
      <span>{errorMessage(error)}</span>
      <button type="button" className={btn.secondary} onClick={onRetry}><UndoIcon width={16} height={16} /> Thử lại</button>
    </div>
  );
}

function studioFormValues(settings: StudioSettings) {
  return {
    name: settings.name,
    phone: settings.phone ?? '',
    address: settings.address ?? '',
    website: settings.website ?? '',
    email: settings.email ?? '',
  };
}

function StudioForm({ settings }: { settings: StudioSettings }) {
  const qc = useQueryClient();
  const toast = useToast();
  const savedForm = studioFormValues(settings);
  const [form, setForm] = useState(savedForm);
  const [color, setColor] = useState(settings.primaryColor);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const dirty = color !== settings.primaryColor || (Object.keys(form) as (keyof typeof form)[])
    .some((key) => form[key] !== savedForm[key]);
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const save = useMutation({
    mutationFn: studioApi.updateSettings,
    onSuccess: async (saved) => {
      qc.setQueryData(settingsKey, saved);
      setForm(studioFormValues(saved));
      setColor(saved.primaryColor);
      await qc.invalidateQueries({ queryKey: meKey });
      toast('Đã lưu thông tin studio');
    },
  });
  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!dirty || save.isPending) return;
        const parsed = updateStudioRequestSchema.safeParse({ ...form, primaryColor: color });
        setErrors(parsed.success ? {} : fieldErrors(parsed.error.issues));
        if (parsed.success) save.mutate(parsed.data);
      }}
    >
      <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2" disabled={save.isPending}>
        <div className="sm:col-span-2">
          <Field label="Tên studio (khách thấy)" error={errors.name}>
            <input className={input} value={form.name} onChange={set('name')} />
          </Field>
        </div>
        <Field label="Số điện thoại liên hệ" error={errors.phone} hint="Hiện ở cuối album và khi album bị khoá.">
          <input className={input} type="tel" value={form.phone} onChange={set('phone')} placeholder="0901 234 567" />
        </Field>
        <Field label="Email liên hệ" error={errors.email}>
          <input className={input} type="email" value={form.email} onChange={set('email')} placeholder="lienhe@studio.vn" />
        </Field>
        <Field label="Địa chỉ" error={errors.address}>
          <input className={input} value={form.address} onChange={set('address')} placeholder="12 Lê Lợi, Quận 1, TP.HCM" />
        </Field>
        <Field label="Website" error={errors.website}>
          <input className={input} type="url" inputMode="url" value={form.website} onChange={set('website')} placeholder="studio.vn" />
        </Field>
        <p className="text-xs text-neutral-500 sm:col-span-2">Mục liên hệ để trống sẽ được ẩn trên album.</p>
        <ColorPicker value={color} onChange={setColor} error={errors.primaryColor} studioName={form.name} logoUrl={settings.logoUrl} />
      </fieldset>
      {dirty && save.isError && (
        <p role="alert" className="text-sm text-error">
          {errorMessage(save.error)}
        </p>
      )}
      <div className="flex justify-end border-t border-neutral-100 pt-4">
        <button type="submit" className={`${btn.primary} w-full sm:w-auto`} disabled={!dirty || save.isPending}>
          <CheckIcon width={16} height={16} /> {save.isPending ? 'Đang lưu…' : 'Lưu'}
        </button>
      </div>
    </form>
  );
}

function ColorSwatches({ presets, current, onChange }: {
  presets: readonly { hex: string; name: string }[];
  current: string;
  onChange: (hex: string | null) => void;
}) {
  return presets.map(({ hex, name }) => (
    <button
      key={hex}
      type="button"
      aria-label={name}
      aria-pressed={current === hex}
      title={name}
      className={`grid size-9 place-items-center rounded-full border border-black/10 ring-offset-2 transition ${current === hex ? 'ring-2 ring-neutral-900' : 'hover:scale-105'}`}
      style={{ backgroundColor: hex, color: onPrimaryColor(hex) }}
      onClick={() => onChange(hex === DEFAULT_PRIMARY ? null : hex)}
    >
      {current === hex && <CheckIcon width={16} height={16} />}
    </button>
  ));
}

function ColorPicker({ value, onChange, error, studioName, logoUrl }: {
  value: string | null;
  onChange: (hex: string | null) => void;
  error?: string | undefined;
  studioName: string;
  logoUrl: string | null;
}) {
  const current = value ?? DEFAULT_PRIMARY;
  return (
    <fieldset className="mt-2 min-w-0 rounded-xl border border-neutral-200 bg-neutral-50/60 px-3 pb-3 sm:col-span-2 sm:px-4 sm:pb-4">
      <legend className="px-1 text-sm font-semibold text-neutral-800">Màu chủ đạo</legend>
      <p className="mb-3 mt-1 text-xs leading-relaxed text-neutral-600">Dùng cho nút và điểm nhấn ở trang quản lý và album của khách.</p>
      <div className="flex flex-wrap items-center gap-2.5">
        <ColorSwatches presets={PRIMARY_PRESETS} current={current} onChange={onChange} />
        <label className="flex items-center gap-2 rounded-full border border-neutral-200 bg-surface py-1 pl-1 pr-3 text-sm text-neutral-700">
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
      <div className="mt-3" role="group" aria-labelledby="pastel-palette-label">
        <p id="pastel-palette-label" className="mb-2 text-xs font-medium text-neutral-600">Màu pastel</p>
        <div className="flex flex-wrap items-center gap-2.5">
          <ColorSwatches presets={PASTEL_PRESETS} current={current} onChange={onChange} />
        </div>
      </div>
      {isTooLight(current) && (
        <p role="status" className="mt-3 flex items-center gap-1.5 text-xs text-amber-700">
          <WarningIcon width={14} height={14} /> Màu này khá nhạt, nút và chữ trên nền trắng sẽ khó nhìn.
        </p>
      )}
      {error && <p className="mt-3 text-xs text-error">{error}</p>}
      <AlbumThemePreview color={current} studioName={studioName} logoUrl={logoUrl} />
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
    <div className="flex items-start gap-3 rounded-xl border border-neutral-200 bg-neutral-50/60 p-3 sm:items-center sm:gap-4 sm:p-4">
      <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-neutral-300 bg-surface text-neutral-500 sm:size-20">
        {logoUrl ? <img src={logoUrl} alt="Logo studio" className="h-full w-full object-contain" /> : <ImageIcon width={26} height={26} />}
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <div>
          <p className="text-sm font-semibold text-neutral-900">{logoUrl ? 'Logo studio' : 'Chưa có logo'}</p>
          <p className="mt-0.5 text-xs leading-relaxed text-neutral-600">PNG, JPG hoặc WebP, tối đa 2 MB. Nên dùng ảnh vuông hoặc nền trong suốt.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className={`${btn.secondary} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-rose-500 ${busy ? 'pointer-events-none opacity-50' : ''}`}>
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
        {error && (
          <p role="alert" className="text-xs text-error">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function TagEditor({ labels }: { labels: string[] }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: ({ next }: { next: string[]; adding: boolean }) => studioApi.saveTagPresets(next),
    onSuccess: (saved, { adding }) => {
      qc.setQueryData(tagPresetsKey, saved);
      if (adding) setDraft('');
      toast('Đã lưu tag');
    },
    onError: (err) => setError(errorMessage(err)),
  });
  const busy = save.isPending;
  const limitReached = labels.length >= TAG_PRESETS_MAX;
  const tagAction = 'grid size-9 shrink-0 place-items-center rounded-lg text-neutral-600 transition hover:bg-neutral-200/70 disabled:opacity-35 disabled:hover:bg-transparent';

  function persist(next: string[], adding = false) {
    if (busy) return;
    const parsed = tagPresetsSchema.safeParse({ labels: next });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Tag không hợp lệ');
    setError(null);
    save.mutate({ next: parsed.data.labels, adding });
  }

  function move(i: number, delta: number) {
    const next = [...labels];
    const [item] = next.splice(i, 1);
    if (item === undefined) return;
    next.splice(i + delta, 0, item);
    persist(next);
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="grid gap-2">
        {labels.map((label, i) => (
          <li key={label} className="flex items-center gap-1 rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-1 pl-3 text-sm">
            <span className="min-w-0 flex-1 py-1.5 font-medium break-words text-neutral-800">{label}</span>
            <button type="button" className={tagAction} aria-label={`Đưa ${label} lên`} title="Đưa lên" disabled={busy || i === 0} onClick={() => move(i, -1)}>
              <ChevronDownIcon width={16} height={16} className="rotate-180" />
            </button>
            <button
              type="button"
              className={tagAction}
              aria-label={`Đưa ${label} xuống`}
              title="Đưa xuống"
              disabled={busy || i === labels.length - 1}
              onClick={() => move(i, 1)}
            >
              <ChevronDownIcon width={16} height={16} />
            </button>
            <button type="button" className={`${tagAction} hover:bg-red-50 hover:text-red-700`} aria-label={`Xoá tag ${label}`} title="Xoá tag" disabled={busy} onClick={() => persist(labels.filter((l) => l !== label))}>
              <TrashIcon width={16} height={16} />
            </button>
          </li>
        ))}
        {labels.length === 0 && <li className="rounded-xl border border-dashed border-neutral-200 px-3 py-4 text-center text-sm text-neutral-500">Chưa có tag nào.</li>}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!limitReached && draft.trim()) persist([...labels, draft], true);
        }}
      >
        <input
          className={`${input} min-w-0`}
          placeholder="Nhập tag mới"
          aria-label="Tag mới"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={busy || limitReached}
        />
        <button type="submit" className={`${btn.secondary} shrink-0`} disabled={busy || limitReached || !draft.trim()}>
          <PlusIcon width={16} height={16} /> Thêm
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-4">
        <span className="text-xs tabular-nums text-neutral-600">{labels.length}/{TAG_PRESETS_MAX} tag</span>
        {busy && <span role="status" className="text-xs text-neutral-600">Đang lưu…</span>}
      </div>
    </div>
  );
}
