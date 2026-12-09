import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminStudio, UpdateAdminStudioRequest } from '@trap-anh/shared';
import { adminApi, adminOverviewKey, adminPlansKey, adminStudiosKey } from '../api/admin';
import { errorMessage } from '../api/http';
import { btn, input } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { DatePicker } from '../ui/DatePicker';
import { Dialog } from '../ui/Dialog';
import { SearchIcon } from '../ui/icons';
import { useToast } from '../ui/toast';
import { useNow } from '../ui/use-now';
import { formatBytes, formatCount, formatDate } from '../ui/format';

const NO_PLAN = '';

interface PlanDraft {
  studio: AdminStudio;
  planId: string;
  planExpiresAt: string | null;
}

export function StudiosPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const now = useNow(60_000);
  const [search, setSearch] = useState('');
  const [planDraft, setPlanDraft] = useState<PlanDraft | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<AdminStudio | null>(null);

  const studios = useQuery({ queryKey: adminStudiosKey, queryFn: ({ signal }) => adminApi.studios(signal) });
  const plans = useQuery({ queryKey: adminPlansKey, queryFn: ({ signal }) => adminApi.plans(signal) });

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateAdminStudioRequest }) => adminApi.updateStudio(id, body),
    onSuccess: (updated) => {
      qc.setQueryData<AdminStudio[]>(adminStudiosKey, (list) => list?.map((s) => (s.id === updated.id ? updated : s)));
      // Số studio đang khoá và số studio của từng gói đổi theo.
      void qc.invalidateQueries({ queryKey: adminOverviewKey });
      void qc.invalidateQueries({ queryKey: adminPlansKey });
      setPlanDraft(null);
      setSuspendTarget(null);
      toast('Đã cập nhật studio');
    },
  });

  const q = search.trim().toLowerCase();
  const rows = (studios.data ?? []).filter(
    (s) => !q || s.name.toLowerCase().includes(q) || s.slug.toLowerCase().includes(q) || (s.ownerEmail ?? '').toLowerCase().includes(q),
  );
  const closeDialogs = () => {
    update.reset();
    setPlanDraft(null);
    setSuspendTarget(null);
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-semibold tracking-tight text-neutral-900">Studio</h1>
        <div className="relative ml-auto w-full max-w-xs">
          <SearchIcon width={16} height={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            className={`${input} rounded-full bg-white py-2 pl-10`}
            type="search"
            placeholder="Tìm theo tên hoặc email"
            aria-label="Tìm studio"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {studios.isPending && <p className="text-sm text-neutral-500">Đang tải studio…</p>}
      {studios.isError && (
        <p role="alert" className="text-sm text-red-600">
          {errorMessage(studios.error)}
        </p>
      )}
      {studios.data?.length === 0 && (
        <p className="rounded-3xl border-2 border-dashed border-neutral-200 bg-white p-14 text-center text-neutral-500">Chưa có studio nào đăng ký.</p>
      )}
      {studios.data && studios.data.length > 0 && rows.length === 0 && <p className="text-sm text-neutral-500">Không có studio nào khớp.</p>}

      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-3xl bg-white shadow-sm ring-1 ring-neutral-900/5">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <thead className="border-b border-neutral-100 text-xs uppercase tracking-wide text-neutral-500">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">Studio</th>
                <th scope="col" className="px-3 py-3 font-medium">Gói</th>
                <th scope="col" className="px-3 py-3 text-right font-medium">Album tháng này</th>
                <th scope="col" className="px-3 py-3 text-right font-medium">Album</th>
                <th scope="col" className="px-3 py-3 text-right font-medium">Ảnh</th>
                <th scope="col" className="px-3 py-3 text-right font-medium">Dung lượng</th>
                <th scope="col" className="px-3 py-3 font-medium">Ngày tạo</th>
                <th scope="col" className="px-5 py-3 text-right font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((s) => {
                const expired = s.planExpiresAt !== null && Date.parse(s.planExpiresAt) <= now;
                return (
                  <tr key={s.id} className={s.suspendedAt ? 'bg-red-50/40' : undefined}>
                    <th scope="row" className="px-5 py-3 font-normal">
                      <span className="flex items-center gap-2">
                        <span className="font-medium text-neutral-900">{s.name}</span>
                        {s.suspendedAt && (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">Đang khoá</span>
                        )}
                      </span>
                      <span className="block text-xs text-neutral-500">{s.ownerEmail ?? 'Không có chủ studio'}</span>
                    </th>
                    <td className="px-3 py-3">
                      <span className="text-neutral-900">{s.plan?.name ?? 'Chưa gán gói'}</span>
                      {s.planExpiresAt && (
                        <span className={`block text-xs ${expired ? 'font-medium text-red-600' : 'text-neutral-500'}`}>
                          {expired ? 'Hết hạn' : 'Hạn'} {formatDate(s.planExpiresAt)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatCount(s.albumsThisMonth)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatCount(s.albumCount)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatCount(s.photoCount)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatBytes(s.storageBytes)}</td>
                    <td className="px-3 py-3 text-neutral-500">{formatDate(s.createdAt)}</td>
                    <td className="px-5 py-3">
                      <span className="flex justify-end gap-1">
                        <button
                          type="button"
                          className={btn.ghost}
                          aria-label={`Đổi gói cho ${s.name}`}
                          onClick={() => setPlanDraft({ studio: s, planId: s.plan?.id ?? NO_PLAN, planExpiresAt: s.planExpiresAt })}
                        >
                          Đổi gói
                        </button>
                        <button
                          type="button"
                          className={`${btn.ghost} ${s.suspendedAt ? '' : 'text-red-600 hover:bg-red-50'}`}
                          aria-label={`${s.suspendedAt ? 'Mở khoá' : 'Khoá'} ${s.name}`}
                          onClick={() => setSuspendTarget(s)}
                        >
                          {s.suspendedAt ? 'Mở khoá' : 'Khoá'}
                        </button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={planDraft !== null} title={`Gói của ${planDraft?.studio.name ?? ''}`} onClose={closeDialogs} locked={update.isPending}>
        {planDraft && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const hasPlan = planDraft.planId !== NO_PLAN;
              update.mutate({
                id: planDraft.studio.id,
                body: { planId: hasPlan ? planDraft.planId : null, planExpiresAt: hasPlan ? planDraft.planExpiresAt : null },
              });
            }}
          >
            <label className="flex flex-col gap-1.5 text-sm font-medium text-neutral-700">
              Gói
              <select className={input} value={planDraft.planId} onChange={(e) => setPlanDraft({ ...planDraft, planId: e.target.value })}>
                <option value={NO_PLAN}>Chưa gán gói (không giới hạn)</option>
                {(plans.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.isActive ? '' : ' (đang tắt)'}
                  </option>
                ))}
              </select>
            </label>
            {planDraft.planId !== NO_PLAN && (
              <DatePicker
                label="Hạn dùng gói"
                value={planDraft.planExpiresAt}
                onChange={(iso) => setPlanDraft({ ...planDraft, planExpiresAt: iso })}
                hint="Để trống là không hết hạn. Hết hạn thì studio dùng giới hạn của gói mặc định."
                placeholder="Không hết hạn"
              />
            )}
            {plans.isError && <p className="text-sm text-red-600">Không tải được danh sách gói.</p>}
            {update.isError && (
              <p role="alert" className="text-sm text-red-600">
                {errorMessage(update.error)}
              </p>
            )}
            <div className="mt-1 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button type="button" className={btn.secondary} onClick={closeDialogs} disabled={update.isPending}>
                Huỷ
              </button>
              <button type="submit" className={btn.primary} disabled={update.isPending}>
                {update.isPending ? 'Đang lưu…' : 'Lưu'}
              </button>
            </div>
          </form>
        )}
      </Dialog>

      <ConfirmDialog
        open={suspendTarget !== null}
        title={suspendTarget?.suspendedAt ? `Mở khoá ${suspendTarget.name}?` : `Khoá ${suspendTarget?.name ?? ''}?`}
        confirmLabel={suspendTarget?.suspendedAt ? 'Mở khoá' : 'Khoá studio'}
        danger={!suspendTarget?.suspendedAt}
        busy={update.isPending}
        onCancel={closeDialogs}
        onConfirm={() => {
          if (suspendTarget) update.mutate({ id: suspendTarget.id, body: { suspended: !suspendTarget.suspendedAt } });
        }}
      >
        {suspendTarget?.suspendedAt
          ? 'Studio sẽ đăng nhập và làm việc lại bình thường.'
          : 'Studio sẽ bị đăng xuất và không đăng nhập được cho tới khi mở khoá. Link album đã gửi khách vẫn mở được.'}
        {update.isError && (
          <p role="alert" className="mt-2 text-red-600">
            {errorMessage(update.error)}
          </p>
        )}
      </ConfirmDialog>
    </main>
  );
}
