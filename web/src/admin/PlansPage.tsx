import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createPlanRequestSchema, updatePlanRequestSchema, type CreatePlanRequest, type Plan, type UpdatePlanRequest } from '@proofing/shared';
import { adminApi, adminPlansKey, publicPlansKey } from '../api/admin';
import { errorMessage } from '../api/http';
import { Field } from '../studio/AuthPages';
import { btn, input } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Dialog } from '../ui/Dialog';
import { fieldErrors } from '../ui/form';
import { PencilIcon, PlusIcon, TrashIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { formatCount, formatVnd } from '../ui/format';

interface PlanForm {
  /** null = đang tạo gói mới. */
  editing: Plan | null;
  code: string;
  name: string;
  priceVnd: string;
  albumsPerMonth: string;
  sortOrder: string;
  isActive: boolean;
  isDefault: boolean;
}

const EMPTY_FORM: PlanForm = {
  editing: null,
  code: '',
  name: '',
  priceVnd: '0',
  albumsPerMonth: '',
  sortOrder: '0',
  isActive: true,
  isDefault: false,
};

/** Chỉ nhận dãy chữ số: "12.5" hay "1e3" thành NaN để schema báo lỗi thay vì âm thầm làm tròn. */
const wholeNumber = (text: string) => (/^\d+$/.test(text.trim()) ? Number.parseInt(text.trim(), 10) : Number.NaN);

export function PlansPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [form, setForm] = useState<PlanForm | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<Plan | null>(null);

  const plans = useQuery({ queryKey: adminPlansKey, queryFn: ({ signal }) => adminApi.plans(signal) });
  const refresh = () => {
    // Đặt gói mặc định mới làm gói cũ mất cờ mặc định, nên tải lại cả danh sách.
    void qc.invalidateQueries({ queryKey: adminPlansKey });
    void qc.invalidateQueries({ queryKey: publicPlansKey });
  };
  const save = useMutation({
    mutationFn: (job: { id: null; body: CreatePlanRequest } | { id: string; body: UpdatePlanRequest }) =>
      job.id === null ? adminApi.createPlan(job.body) : adminApi.updatePlan(job.id, job.body),
    onSuccess: (_plan, job) => {
      refresh();
      setForm(null);
      toast(job.id === null ? 'Đã tạo gói' : 'Đã lưu gói');
    },
  });
  const openForm = (next: PlanForm | null) => {
    save.reset();
    setErrors({});
    setForm(next);
  };
  const closeForm = () => openForm(null);
  const remove = useMutation({
    mutationFn: (plan: Plan) => adminApi.deletePlan(plan.id),
    onSuccess: () => {
      refresh();
      setDeleteTarget(null);
      toast('Đã xoá gói');
    },
  });

  const openEdit = (p: Plan) =>
    openForm({
      editing: p,
      code: p.code,
      name: p.name,
      priceVnd: String(p.priceVnd),
      albumsPerMonth: p.albumsPerMonth === null ? '' : String(p.albumsPerMonth),
      sortOrder: String(p.sortOrder),
      isActive: p.isActive,
      isDefault: p.isDefault,
    });

  const submit = (f: PlanForm) => {
    const fields = {
      name: f.name,
      priceVnd: wholeNumber(f.priceVnd),
      albumsPerMonth: f.albumsPerMonth.trim() === '' ? null : wholeNumber(f.albumsPerMonth),
      sortOrder: wholeNumber(f.sortOrder),
      isActive: f.isActive,
      isDefault: f.isDefault,
    };
    if (f.editing) {
      const parsed = updatePlanRequestSchema.safeParse(fields);
      setErrors(parsed.success ? {} : fieldErrors(parsed.error.issues));
      if (parsed.success) save.mutate({ id: f.editing.id, body: parsed.data });
      return;
    }
    const parsed = createPlanRequestSchema.safeParse({ ...fields, code: f.code });
    setErrors(parsed.success ? {} : fieldErrors(parsed.error.issues));
    if (parsed.success) save.mutate({ id: null, body: parsed.data });
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight text-neutral-900">Gói</h1>
        <button
          type="button"
          className={`${btn.primary} ml-auto`}
          onClick={() => openForm(EMPTY_FORM)}
        >
          <PlusIcon width={16} height={16} /> Tạo gói
        </button>
      </div>

      {plans.isPending && <p className="text-sm text-neutral-500">Đang tải gói…</p>}
      {plans.isError && (
        <p role="alert" className="text-sm text-red-600">
          {errorMessage(plans.error)}
        </p>
      )}
      {plans.data?.length === 0 && (
        <p className="rounded-3xl border-2 border-dashed border-neutral-200 bg-white p-14 text-center text-neutral-500">
          Chưa có gói nào. Studio đăng ký mới sẽ không bị giới hạn cho tới khi có gói mặc định.
        </p>
      )}

      {plans.data && plans.data.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {plans.data.map((p) => (
            <li key={p.id} aria-label={`Gói ${p.name}`} className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-neutral-900/5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold tracking-tight text-neutral-900">{p.name}</h2>
                <code className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs text-neutral-600">{p.code}</code>
                {p.isDefault && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">Mặc định</span>}
                {!p.isActive && <span className="rounded-full bg-neutral-200 px-2 py-0.5 text-xs font-medium text-neutral-600">Đang tắt</span>}
              </div>
              <p className="text-2xl font-semibold tracking-tight text-neutral-900">
                {p.priceVnd === 0 ? 'Miễn phí' : formatVnd(p.priceVnd)}
                {p.priceVnd > 0 && <span className="text-sm font-normal text-neutral-500"> / năm</span>}
              </p>
              <dl className="grid grid-cols-2 gap-2 text-sm">
                <div>
                  <dt className="text-neutral-500">Album mỗi tháng</dt>
                  <dd className="font-medium text-neutral-900">{p.albumsPerMonth === null ? 'Không giới hạn' : formatCount(p.albumsPerMonth)}</dd>
                </div>
                <div>
                  <dt className="text-neutral-500">Studio đang dùng</dt>
                  <dd className="font-medium text-neutral-900">{formatCount(p.studioCount)}</dd>
                </div>
              </dl>
              <div className="mt-auto flex gap-1 border-t border-neutral-100 pt-3">
                <button type="button" className={btn.ghost} aria-label={`Sửa gói ${p.name}`} onClick={() => openEdit(p)}>
                  <PencilIcon width={16} height={16} /> Sửa
                </button>
                <button
                  type="button"
                  className={`${btn.ghost} ml-auto text-red-600 hover:bg-red-50`}
                  aria-label={`Xoá gói ${p.name}`}
                  onClick={() => {
                    remove.reset();
                    setDeleteTarget(p);
                  }}
                >
                  <TrashIcon width={16} height={16} /> Xoá
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={form !== null} title={form?.editing ? `Sửa gói ${form.editing.name}` : 'Tạo gói'} onClose={closeForm} locked={save.isPending}>
        {form && (
          <form
            className="flex flex-col gap-3"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              submit(form);
            }}
          >
            <Field label="Tên gói" error={errors.name}>
              <input className={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            {!form.editing && (
              <Field label="Mã gói" error={errors.code} hint="Chữ thường, số, gạch ngang. Không đổi được sau khi tạo.">
                <input className={input} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} autoCapitalize="none" />
              </Field>
            )}
            <Field label="Giá một năm (đồng)" error={errors.priceVnd} hint="Nhập 0 cho gói miễn phí.">
              <input className={input} inputMode="numeric" value={form.priceVnd} onChange={(e) => setForm({ ...form, priceVnd: e.target.value })} />
            </Field>
            <Field label="Số album mỗi tháng" error={errors.albumsPerMonth} hint="Để trống là không giới hạn.">
              <input
                className={input}
                inputMode="numeric"
                placeholder="Không giới hạn"
                value={form.albumsPerMonth}
                onChange={(e) => setForm({ ...form, albumsPerMonth: e.target.value })}
              />
            </Field>
            <Field label="Thứ tự hiển thị" error={errors.sortOrder} hint="Số nhỏ đứng trước trên bảng giá.">
              <input className={input} inputMode="numeric" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              Đang bật (hiện trên bảng giá)
            </label>
            {errors.isActive && <p className="text-xs text-red-600">{errors.isActive}</p>}
            <label className="flex items-center gap-2 text-sm text-neutral-700">
              <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
              Gói mặc định cho studio đăng ký mới
            </label>
            {save.isError && (
              <p role="alert" className="text-sm text-red-600">
                {errorMessage(save.error)}
              </p>
            )}
            <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className={btn.secondary} onClick={closeForm} disabled={save.isPending}>
                Huỷ
              </button>
              <button type="submit" className={btn.primary} disabled={save.isPending}>
                {save.isPending ? 'Đang lưu…' : form.editing ? 'Lưu' : 'Tạo gói'}
              </button>
            </div>
          </form>
        )}
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title={`Xoá gói ${deleteTarget?.name ?? ''}?`}
        confirmLabel="Xoá gói"
        danger
        busy={remove.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) remove.mutate(deleteTarget);
        }}
      >
        Chỉ xoá được gói không còn studio nào dùng và không phải gói mặc định.
        {remove.isError && (
          <p role="alert" className="mt-2 text-red-600">
            {errorMessage(remove.error)}
          </p>
        )}
      </ConfirmDialog>
    </main>
  );
}
