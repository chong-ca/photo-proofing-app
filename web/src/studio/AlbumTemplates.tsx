import { useState, type FormEvent, type ReactNode } from 'react';
import { CheckIcon, CloseIcon, FolderIcon, PencilIcon, PlusIcon, SettingsIcon, TrashIcon, UndoIcon } from '../ui/icons';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { albumTemplateInputSchema, type AlbumTemplate, type AlbumTemplateInput } from '@trap-anh/shared';
import { showAlbumFolders } from '../album-folders';
import { albumTemplatesApi, albumTemplatesKey } from '../api/album-templates';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { Dialog } from '../ui/Dialog';
import { fieldErrors } from '../ui/form';
import { useToast } from '../ui/toast';
import { Field } from './AuthPages';
import { folderNamesFromText } from './album-template-fields';

type Editor = 'create' | { editing: AlbumTemplate } | { removing: AlbumTemplate } | null;

export function StudioAlbumPackages() {
  const [editor, setEditor] = useState<Editor>(null);
  const qc = useQueryClient();
  const close = () => setEditor(null);
  const saved = async () => {
    await qc.invalidateQueries({ queryKey: albumTemplatesKey });
    close();
  };

  return (
    <section aria-labelledby="studio-album-packages-heading" className="rounded-panel bg-white p-6 shadow-sm ring-1 ring-neutral-900/5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="studio-album-packages-heading" className="mb-1 text-lg font-semibold tracking-tight">Gói chụp của studio</h2>
          <p className="text-sm text-neutral-500">
            Lưu số ảnh và hạn chọn để dùng khi tạo album.
            {showAlbumFolders && ' Gói cũng có thể lưu danh sách thư mục.'}
          </p>
        </div>
        <button type="button" className={btn.primary} onClick={() => setEditor('create')}><PlusIcon width={16} height={16} /> Tạo gói chụp</button>
      </div>
      <TemplateList renderActions={(template) => (
        <>
          <button type="button" className={btn.secondary} aria-label={`Sửa gói ${template.name}`} onClick={() => setEditor({ editing: template })}><PencilIcon width={16} height={16} /> Sửa</button>
          <button type="button" className={`${btn.ghost} text-red-700`} aria-label={`Xóa gói ${template.name}`} onClick={() => setEditor({ removing: template })}><TrashIcon width={16} height={16} /> Xóa</button>
        </>
      )} />
      {editor === 'create' && <TemplateEditor template={undefined} onClose={close} onSaved={saved} />}
      {editor && editor !== 'create' && 'editing' in editor && (
        <TemplateEditor template={editor.editing} onClose={close} onSaved={saved} />
      )}
      {editor && editor !== 'create' && 'removing' in editor && (
        <RemoveTemplate template={editor.removing} onClose={close} onRemoved={saved} />
      )}
    </section>
  );
}

export function AlbumPackagePicker({ onApply }: { onApply: (template: AlbumTemplate) => void }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const close = () => setOpen(false);

  function apply(template: AlbumTemplate) {
    onApply(template);
    close();
    toast(`Đã áp dụng gói “${template.name}”`);
  }

  return (
    <div className="mb-5">
      <button type="button" className={btn.secondary} onClick={() => setOpen(true)}><FolderIcon width={16} height={16} /> Chọn gói chụp</button>
      {open && (
        <Dialog open title="Chọn gói chụp" onClose={close}>
          <TemplateList renderActions={(template) => (
            <button type="button" className={btn.primary} aria-label={`Dùng gói ${template.name}`} onClick={() => apply(template)}><CheckIcon width={16} height={16} /> Dùng gói</button>
          )} />
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/studio/settings" className={btn.secondary}><SettingsIcon width={16} height={16} /> Quản lý gói chụp</Link>
            <button type="button" className={btn.secondary} onClick={close}><CloseIcon width={16} height={16} /> Đóng</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function TemplateList({ renderActions }: { renderActions: (template: AlbumTemplate) => ReactNode }) {
  const templates = useQuery({
    queryKey: albumTemplatesKey,
    queryFn: ({ signal }) => albumTemplatesApi.list(signal),
  });
  if (templates.isPending) return <p className="text-sm text-neutral-500">Đang tải gói chụp…</p>;
  if (templates.isError && !templates.data) return (
    <div className="text-sm text-red-600" role="alert">
      {errorMessage(templates.error)}{' '}
      <button type="button" className="inline-flex items-center gap-1.5 underline" onClick={() => void templates.refetch()}><UndoIcon width={16} height={16} /> Thử lại</button>
    </div>
  );
  if (!templates.data?.length) return <p className="text-sm text-neutral-500">Chưa có gói chụp nào.</p>;

  return (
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
          <div className="flex flex-wrap items-center gap-2">{renderActions(template)}</div>
        </li>
      ))}
    </ul>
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
      welcomeMessage: template?.welcomeMessage ?? null,
      folderNames: showAlbumFolders ? folderNamesFromText(folders) : (template?.folderNames ?? []),
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error.issues));
    setErrors({});
    save.mutate(parsed.data);
  }

  return (
    <Dialog open title={template ? 'Sửa gói chụp' : 'Tạo gói chụp'} onClose={onClose} locked={save.isPending}>
      <form noValidate className="flex flex-col gap-4" onSubmit={submit}>
        <Field label="Tên gói" error={errors.name}>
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
        {showAlbumFolders && (
          <Field label="Thư mục ảnh" error={errors.folderNames} hint="Mỗi tên một dòng">
            <textarea className={input} rows={3} value={folders} onChange={(event) => setFolders(event.target.value)} />
          </Field>
        )}
        {save.isError && <p className="text-sm text-red-600" role="alert">{errorMessage(save.error)}</p>}
        <div className="flex gap-2">
          <button type="submit" className={btn.primary} disabled={save.isPending}><CheckIcon width={16} height={16} /> Lưu gói</button>
          <button type="button" className={btn.secondary} disabled={save.isPending} onClick={onClose}><CloseIcon width={16} height={16} /> Hủy</button>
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
    <Dialog open title="Xóa gói chụp?" onClose={onClose} locked={remove.isPending}>
      <p className="text-sm text-neutral-700">Xóa gói “{template.name}”. Các album đã tạo từ gói này vẫn dùng được.</p>
      {remove.isError && <p className="mt-3 text-sm text-red-600" role="alert">{errorMessage(remove.error)}</p>}
      <div className="mt-4 flex gap-2">
        <button type="button" className={btn.danger} disabled={remove.isPending} onClick={() => remove.mutate()}><TrashIcon width={16} height={16} /> Xóa gói</button>
        <button type="button" className={btn.secondary} disabled={remove.isPending} onClick={onClose}><CloseIcon width={16} height={16} /> Hủy</button>
      </div>
    </Dialog>
  );
}
