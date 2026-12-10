import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { albumTemplateInputSchema, type AlbumTemplate, type AlbumTemplateInput } from '@trap-anh/shared';
import { albumTemplatesApi, albumTemplatesKey } from '../api/album-templates';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { Dialog } from '../ui/Dialog';
import { fieldErrors } from '../ui/form';
import { useToast } from '../ui/toast';
import { Field } from './AuthPages';
import { folderNamesFromText } from './album-template-fields';

type Panel = 'closed' | 'list' | 'create' | { editing: AlbumTemplate } | { removing: AlbumTemplate };

export function AlbumTemplates({ onApply }: { onApply: (template: AlbumTemplate) => void }) {
  const [panel, setPanel] = useState<Panel>('closed');
  const qc = useQueryClient();
  const toast = useToast();
  const templates = useQuery({
    queryKey: albumTemplatesKey,
    queryFn: ({ signal }) => albumTemplatesApi.list(signal),
    enabled: panel !== 'closed',
  });

  function apply(template: AlbumTemplate) {
    onApply(template);
    setPanel('closed');
    toast(`Đã áp dụng mẫu “${template.name}”`);
  }

  function refresh() {
    return qc.invalidateQueries({ queryKey: albumTemplatesKey });
  }

  const saved = async () => {
    await refresh();
    setPanel('list');
  };

  return (
    <div className="mb-5">
      <button type="button" className={btn.secondary} onClick={() => setPanel('list')}>Mẫu album</button>
      {panel === 'list' && (
        <Dialog open title="Mẫu album" onClose={() => setPanel('closed')}>
          {templates.isPending && <p className="text-sm text-neutral-500">Đang tải mẫu…</p>}
          {templates.isError && (
            <div className="text-sm text-red-600" role="alert">
              {errorMessage(templates.error)}{' '}
              <button type="button" className="underline" onClick={() => void templates.refetch()}>Thử lại</button>
            </div>
          )}
          {templates.data?.length === 0 && <p className="text-sm text-neutral-500">Chưa có mẫu album nào.</p>}
          {templates.data && templates.data.length > 0 && (
            <ul className="divide-y divide-neutral-200">
              {templates.data.map((template) => (
                <li key={template.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0 break-words">
                    <p className="text-sm font-medium">{template.name}</p>
                    <p className="text-xs text-neutral-500">
                      {template.quota === null ? 'Không giới hạn số ảnh' : `${template.quota} ảnh`}
                      {template.selectionDays !== null && ` · ${template.selectionDays} ngày chọn`}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className={btn.primary} aria-label={`Dùng mẫu ${template.name}`} onClick={() => apply(template)}>Dùng mẫu</button>
                    <button type="button" className={btn.secondary} aria-label={`Sửa mẫu ${template.name}`} onClick={() => setPanel({ editing: template })}>Sửa</button>
                    <button type="button" className="px-2 text-sm text-red-700" aria-label={`Xóa mẫu ${template.name}`} onClick={() => setPanel({ removing: template })}>Xóa</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex gap-2">
            <button type="button" className={btn.primary} onClick={() => setPanel('create')}>Tạo mẫu</button>
            <button type="button" className={btn.secondary} onClick={() => setPanel('closed')}>Đóng</button>
          </div>
        </Dialog>
      )}
      {(panel === 'create' || (typeof panel === 'object' && 'editing' in panel)) && (
        <TemplateEditor template={panel === 'create' ? undefined : panel.editing} onClose={() => setPanel('list')} onSaved={saved} />
      )}
      {typeof panel === 'object' && 'removing' in panel && (
        <RemoveTemplate template={panel.removing} onClose={() => setPanel('list')} onRemoved={saved} />
      )}
    </div>
  );
}

function TemplateEditor({ template, onClose, onSaved }: {
  template: AlbumTemplate | undefined;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(template?.name ?? '');
  const [quota, setQuota] = useState(template?.quota?.toString() ?? '');
  const [days, setDays] = useState(template?.selectionDays?.toString() ?? '');
  const [welcome, setWelcome] = useState(template?.welcomeMessage ?? '');
  const [folders, setFolders] = useState(template?.folderNames.join('\n') ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    mutationFn: (data: AlbumTemplateInput) => template ? albumTemplatesApi.update(template.id, data) : albumTemplatesApi.create(data),
    onSuccess: onSaved,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = albumTemplateInputSchema.safeParse({
      name,
      quota: quota === '' ? null : Number(quota),
      selectionDays: days === '' ? null : Number(days),
      welcomeMessage: welcome.trim() || null,
      folderNames: folderNamesFromText(folders),
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error.issues));
    setErrors({});
    save.mutate(parsed.data);
  }

  return (
    <Dialog open title={template ? 'Sửa mẫu album' : 'Tạo mẫu album'} onClose={onClose} locked={save.isPending}>
      <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
        <Field label="Tên mẫu" error={errors.name}>
          <input className={input} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Số ảnh trong gói" error={errors.quota} hint="Để trống nếu không giới hạn">
            <input className={input} type="number" min={1} value={quota} onChange={(event) => setQuota(event.target.value)} />
          </Field>
          <Field label="Số ngày chọn ảnh" error={errors.selectionDays} hint="Tính từ ngày tạo album">
            <input className={input} type="number" min={1} value={days} onChange={(event) => setDays(event.target.value)} />
          </Field>
        </div>
        <Field label="Lời chào của studio" error={errors.welcomeMessage}>
          <textarea className={input} rows={3} maxLength={500} value={welcome} onChange={(event) => setWelcome(event.target.value)} />
        </Field>
        <Field label="Thư mục ảnh" error={errors.folderNames} hint="Mỗi tên một dòng">
          <textarea className={input} rows={3} value={folders} onChange={(event) => setFolders(event.target.value)} />
        </Field>
        {save.isError && <p className="text-sm text-red-600" role="alert">{errorMessage(save.error)}</p>}
        <div className="flex gap-2">
          <button type="submit" className={btn.primary} disabled={save.isPending}>Lưu mẫu</button>
          <button type="button" className={btn.secondary} disabled={save.isPending} onClick={onClose}>Quay lại</button>
        </div>
      </form>
    </Dialog>
  );
}

function RemoveTemplate({ template, onClose, onRemoved }: {
  template: AlbumTemplate;
  onClose: () => void;
  onRemoved: () => Promise<void>;
}) {
  const remove = useMutation({ mutationFn: () => albumTemplatesApi.remove(template.id), onSuccess: onRemoved });
  return (
    <Dialog open title="Xóa mẫu album?" onClose={onClose} locked={remove.isPending}>
      <p className="text-sm text-neutral-700">Xóa mẫu “{template.name}”. Các album đã tạo từ mẫu vẫn dùng được.</p>
      {remove.isError && <p className="mt-3 text-sm text-red-600" role="alert">{errorMessage(remove.error)}</p>}
      <div className="mt-4 flex gap-2">
        <button type="button" className={btn.danger} disabled={remove.isPending} onClick={() => remove.mutate()}>Xóa mẫu</button>
        <button type="button" className={btn.secondary} disabled={remove.isPending} onClick={onClose}>Quay lại</button>
      </div>
    </Dialog>
  );
}
