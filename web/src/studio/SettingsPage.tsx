import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TAG_PRESETS_MAX, tagPresetsSchema, updateStudioRequestSchema, type StudioSettings } from '@proofing/shared';
import { meKey, settingsKey, studioApi, tagPresetsKey } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { fieldErrors } from '../ui/form';
import { useToast } from '../ui/toast';
import { Field } from './AuthPages';

export function SettingsPage() {
  const settings = useQuery({ queryKey: settingsKey, queryFn: ({ signal }) => studioApi.settings(signal) });
  const tags = useQuery({ queryKey: tagPresetsKey, queryFn: ({ signal }) => studioApi.tagPresets(signal) });
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-8">
      <h1 className="text-3xl font-semibold tracking-tight">Cài đặt</h1>
      <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-neutral-900/5">
        <h2 className="mb-4 text-lg font-semibold tracking-tight">Thông tin studio</h2>
        {settings.data ? <StudioForm settings={settings.data} /> : <p className="text-sm text-neutral-500">Đang tải…</p>}
      </section>
      <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-neutral-900/5">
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
  const [name, setName] = useState(settings.name);
  const [phone, setPhone] = useState(settings.phone ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: studioApi.updateSettings,
    onSuccess: async (saved) => {
      qc.setQueryData(settingsKey, saved);
      await qc.invalidateQueries({ queryKey: meKey });
      toast('Đã lưu thông tin studio');
    },
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const parsed = updateStudioRequestSchema.safeParse({ name, phone });
        setErrors(parsed.success ? {} : fieldErrors(parsed.error.issues));
        if (parsed.success) save.mutate(parsed.data);
      }}
    >
      <Field label="Tên studio (khách thấy)" error={errors.name}>
        <input className={input} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Số điện thoại liên hệ" error={errors.phone} hint="Hiện cho khách khi album bị khoá hoặc hết hạn. Để trống nếu không muốn hiện.">
        <input className={input} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0901 234 567" />
      </Field>
      {save.isError && (
        <p role="alert" className="text-sm text-red-600">
          {errorMessage(save.error)}
        </p>
      )}
      <div>
        <button type="submit" className={btn.primary} disabled={save.isPending}>
          Lưu
        </button>
      </div>
    </form>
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
          <li key={label} className="flex items-center gap-1 rounded-2xl bg-neutral-50 py-1 pl-4 pr-1 text-sm">
            <span className="flex-1 font-medium">{label}</span>
            <button type="button" className={btn.ghost} aria-label={`Đưa ${label} lên`} disabled={i === 0} onClick={() => move(i, -1)}>
              ↑
            </button>
            <button
              type="button"
              className={btn.ghost}
              aria-label={`Đưa ${label} xuống`}
              disabled={i === labels.length - 1}
              onClick={() => move(i, 1)}
            >
              ↓
            </button>
            <button type="button" className={`${btn.ghost} text-red-600`} aria-label={`Xoá tag ${label}`} onClick={() => setLabels(labels.filter((l) => l !== label))}>
              Xoá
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
          Thêm
        </button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div>
        <button type="button" className={btn.primary} disabled={!dirty || save.isPending} onClick={() => save.mutate(labels)}>
          Lưu danh sách tag
        </button>
      </div>
    </div>
  );
}
