import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon, CloseIcon, FolderIcon, PencilIcon, PlusIcon, SettingsIcon, TrashIcon, UndoIcon } from '../ui/icons';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { albumTemplateInputSchema, type AlbumPackageColor, type AlbumTemplate, type AlbumTemplateInput } from '@trap-anh/shared';
import { showAlbumFolders } from '../album-folders';
import { albumTemplatesApi, albumTemplatesKey, albumTemplatesQuery } from '../api/album-templates';
import { albumsKey } from '../api/studio';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { Dialog } from '../ui/Dialog';
import { fieldErrors } from '../ui/form';
import { AlbumPackageBadge } from './AlbumPackageBadge';
import { Field } from './AuthPages';
import { SettingsSection } from './SettingsSection';
import { folderNamesFromText } from './album-template-fields';

type Editor = 'create' | { editing: AlbumTemplate } | { removing: AlbumTemplate } | null;
type PackageDetails = Pick<AlbumTemplate, 'quota' | 'selectionDays' | 'gatePhotoCount' | 'tablePhotoCount'>;

function AlbumPackageDetails({ details, singleLine = false }: { details: PackageDetails; singleLine?: boolean }) {
  const { quota, selectionDays, gatePhotoCount, tablePhotoCount } = details;
  const selection = quota === null ? 'Không giới hạn số ảnh' : `${quota} ảnh`;
  const selectionDetails = selectionDays === null ? selection : `${selection} · ${selectionDays} ngày chọn`;
  const printDetails = [
    singleLine || gatePhotoCount > 0 ? `${gatePhotoCount} ảnh cổng` : '',
    singleLine || tablePhotoCount > 0 ? `${tablePhotoCount} ảnh để bàn` : '',
  ].filter(Boolean).join(' · ');

  if (singleLine) {
    return (
      <p className="col-span-full w-full min-w-0 overflow-x-auto text-xs whitespace-nowrap text-neutral-500">
        {selectionDetails} · {printDetails}
      </p>
    );
  }
  return (
    <>
      <p className="mt-1 text-xs text-neutral-500">{selectionDetails}</p>
      {printDetails && <p className="mt-0.5 text-xs text-neutral-500">{printDetails}</p>}
    </>
  );
}

export function StudioAlbumPackages() {
  const [editor, setEditor] = useState<Editor>(null);
  const qc = useQueryClient();
  const close = () => setEditor(null);
  const saved = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: albumTemplatesKey }),
      qc.invalidateQueries({ queryKey: albumsKey }),
    ]);
    close();
  };

  return (
    <SettingsSection
      id="studio-album-packages"
      title="Gói chụp của studio"
      description={`Lưu số ảnh và hạn chọn để dùng khi tạo album.${showAlbumFolders ? ' Gói cũng có thể lưu danh sách thư mục.' : ''}`}
      icon={<FolderIcon width={20} height={20} />}
    >
      <div className="mb-4">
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
    </SettingsSection>
  );
}

export function AlbumPackagePicker({ selectionLabel, selectionColor, selectionDetails, onApply, onClear }: {
  selectionLabel: string;
  selectionColor: AlbumPackageColor | undefined;
  selectionDetails?: PackageDetails | undefined;
  onApply: (template: AlbumTemplate) => void;
  onClear?: (() => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const labelId = useId();
  const close = () => setOpen(false);

  function apply(template: AlbumTemplate) {
    onApply(template);
    close();
  }

  return (
    <div className="mb-5">
      <div className="grid items-start gap-x-3 gap-y-2 rounded-panel border border-neutral-200 bg-neutral-50 p-3 min-[320px]:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <p id={labelId} className="text-xs font-medium text-neutral-600">Gói chụp đang áp dụng</p>
          <p role="status" aria-labelledby={labelId} className="mt-0.5 break-words text-sm font-semibold text-neutral-900">
            {selectionColor ? <AlbumPackageBadge color={selectionColor} label={selectionLabel} /> : selectionLabel}
          </p>
        </div>
        <button type="button" className={`${btn.secondary} justify-self-end whitespace-nowrap`} aria-haspopup="dialog" onClick={() => setOpen(true)}><FolderIcon width={16} height={16} /> Chọn gói chụp</button>
        {selectionDetails && <AlbumPackageDetails details={selectionDetails} singleLine />}
      </div>
      {open && createPortal(
        <Dialog open title="Chọn gói chụp" onClose={close}>
          <TemplateList renderActions={(template) => (
            <button type="button" className={btn.primary} aria-label={`Dùng gói ${template.name}`} onClick={() => apply(template)}><CheckIcon width={16} height={16} /> Dùng gói</button>
          )} />
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            {onClear && (
              <button type="button" className={btn.secondary} onClick={() => { onClear(); close(); }}>Bỏ gói chụp</button>
            )}
            <Link to="/studio/settings" className={btn.secondary}><SettingsIcon width={16} height={16} /> Quản lý gói chụp</Link>
            <button type="button" className={btn.secondary} onClick={close}><CloseIcon width={16} height={16} /> Đóng</button>
          </div>
        </Dialog>,
        document.body,
      )}
    </div>
  );
}

function TemplateList({ renderActions }: { renderActions: (template: AlbumTemplate) => ReactNode }) {
  const templates = useQuery(albumTemplatesQuery);
  if (templates.isPending) return <p className="text-sm text-neutral-500">Đang tải gói chụp…</p>;
  if (templates.isError && !templates.data) return (
    <div className="text-sm text-error" role="alert">
      {errorMessage(templates.error)}{' '}
      <button type="button" className="inline-flex items-center gap-1.5 underline" onClick={() => void templates.refetch()}><UndoIcon width={16} height={16} /> Thử lại</button>
    </div>
  );
  if (!templates.data?.length) return <p className="rounded-xl border border-dashed border-neutral-200 px-3 py-4 text-center text-sm text-neutral-500">Chưa có gói chụp nào.</p>;

  return (
    <ul className="divide-y divide-neutral-200">
      {templates.data.map((template) => (
        <li key={template.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 py-3">
          <div className="min-w-0 break-words">
            <AlbumPackageBadge color={template.color} label={template.name} />
            <AlbumPackageDetails details={template} />
          </div>
          <div className="flex items-center justify-end gap-2 whitespace-nowrap">{renderActions(template)}</div>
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
  const savedName = template?.name ?? '';
  const savedQuota = template?.quota?.toString() ?? '';
  const savedDays = template?.selectionDays?.toString() ?? '';
  const savedFolders = template?.folderNames.join('\n') ?? '';
  const [name, setName] = useState(savedName);
  const [quota, setQuota] = useState(savedQuota);
  const [days, setDays] = useState(savedDays);
  const [folders, setFolders] = useState(savedFolders);
  const [gatePhotos, setGatePhotos] = useState(String(template?.gatePhotoCount ?? 0));
  const [tablePhotos, setTablePhotos] = useState(String(template?.tablePhotoCount ?? 0));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const gatePhotoCount = Number(gatePhotos);
  const tablePhotoCount = Number(tablePhotos);
  const dirty = name !== savedName || quota !== savedQuota || days !== savedDays || folders !== savedFolders
    || gatePhotoCount !== (template?.gatePhotoCount ?? 0) || tablePhotoCount !== (template?.tablePhotoCount ?? 0);
  const save = useMutation({
    mutationFn: (data: AlbumTemplateInput) => template ? albumTemplatesApi.update(template.id, data) : albumTemplatesApi.create(data),
    onSuccess: onSaved,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || save.isPending) return;
    const parsed = albumTemplateInputSchema.safeParse({
      name,
      quota: quota === '' ? null : Number(quota),
      selectionDays: days === '' ? null : Number(days),
      gatePhotoCount,
      tablePhotoCount,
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
          <Field label="Số lượng ảnh cổng" error={errors.gatePhotoCount}>
            <input className={input} type="number" inputMode="numeric" min={0} step={1} placeholder="0" value={gatePhotos} onChange={(event) => setGatePhotos(event.target.value)} />
          </Field>
          <Field label="Số lượng ảnh để bàn" error={errors.tablePhotoCount}>
            <input className={input} type="number" inputMode="numeric" min={0} step={1} placeholder="0" value={tablePhotos} onChange={(event) => setTablePhotos(event.target.value)} />
          </Field>
        </div>
        {showAlbumFolders && (
          <Field label="Thư mục ảnh" error={errors.folderNames} hint="Mỗi tên một dòng">
            <textarea className={input} rows={3} value={folders} onChange={(event) => setFolders(event.target.value)} />
          </Field>
        )}
        {save.isError && <p className="text-sm text-error" role="alert">{errorMessage(save.error)}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="submit" className={btn.primary} disabled={!dirty || save.isPending}><CheckIcon width={16} height={16} /> Lưu gói</button>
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
      {remove.isError && <p className="mt-3 text-sm text-error" role="alert">{errorMessage(remove.error)}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button type="button" className={btn.danger} disabled={remove.isPending} onClick={() => remove.mutate()}><TrashIcon width={16} height={16} /> Xóa gói</button>
        <button type="button" className={btn.secondary} disabled={remove.isPending} onClick={onClose}><CloseIcon width={16} height={16} /> Hủy</button>
      </div>
    </Dialog>
  );
}
