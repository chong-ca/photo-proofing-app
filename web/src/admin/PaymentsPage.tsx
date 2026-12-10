import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { bankTransferSettingsSchema, type AdminTransferOrder, type ReviewTransferRequest } from '@trap-anh/shared';
import { adminStudiosKey } from '../api/admin';
import { adminOrdersKey, bankSettingsKey, billingApi, studioBillingKey } from '../api/billing';
import { errorMessage } from '../api/http';
import { btn, chip, input } from '../ui/button';
import { Dialog } from '../ui/Dialog';
import { formatDate, formatVnd } from '../ui/format';
import { TransferStatus, transferLabels } from '../ui/TransferStatus';
import { useToast } from '../ui/toast';

const filters = ['PENDING', 'APPROVED', 'REJECTED', 'all'] as const;
type Filter = (typeof filters)[number];

export function PaymentsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('PENDING');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [decision, setDecision] = useState<{ order: AdminTransferOrder; status: ReviewTransferRequest['status'] } | null>(null);
  const settings = useQuery({ queryKey: bankSettingsKey, queryFn: ({ signal }) => billingApi.settings(signal) });
  const orders = useQuery({ queryKey: adminOrdersKey, queryFn: ({ signal }) => billingApi.orders(signal) });

  const save = useMutation({
    mutationFn: billingApi.saveSettings,
    onSuccess: (bank) => {
      qc.setQueryData(bankSettingsKey, { bank });
      void qc.invalidateQueries({ queryKey: studioBillingKey });
      setSettingsOpen(false);
      toast('Đã lưu tài khoản nhận chuyển khoản');
    },
    onError: (error) => toast(errorMessage(error), 'error'),
  });
  const review = useMutation({
    mutationFn: ({ id, body }: { id: string; body: ReviewTransferRequest }) => billingApi.review(id, body),
    onSuccess: (order) => {
      setDecision(null);
      setFilter(order.status);
      void qc.invalidateQueries({ queryKey: adminOrdersKey });
      void qc.invalidateQueries({ queryKey: adminStudiosKey });
      void qc.invalidateQueries({ queryKey: studioBillingKey });
      toast(order.status === 'APPROVED' ? 'Đã xác nhận chuyển khoản và kích hoạt gói' : 'Đã từ chối đơn chuyển khoản');
    },
    onError: (error) => {
      toast(errorMessage(error), 'error');
      void qc.invalidateQueries({ queryKey: adminOrdersKey });
    },
  });

  function saveBank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = bankTransferSettingsSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!parsed.success) {
      toast(parsed.error.issues[0]?.message ?? 'Kiểm tra lại thông tin tài khoản', 'error');
      return;
    }
    save.mutate(parsed.data);
  }

  function submitReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision) return;
    const value = new FormData(event.currentTarget).get('reason');
    const reason = typeof value === 'string' ? value.trim() : '';
    if (decision.status === 'REJECTED' && !reason) {
      toast('Nhập lý do từ chối', 'error');
      return;
    }
    const body: ReviewTransferRequest = decision.status === 'APPROVED'
      ? { status: 'APPROVED' }
      : { status: 'REJECTED', reason };
    review.mutate({ id: decision.order.id, body });
  }

  const bank = settings.data?.bank;
  const visible = orders.data?.filter((order) => filter === 'all' || filter === order.status) ?? [];
  const pendingCount = orders.data?.filter((order) => order.status === 'PENDING').length;

  return (
    <main className="mx-auto max-w-6xl space-y-7 px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-neutral-900">Thanh toán</h1>
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-neutral-200 bg-white p-5">
        <div>
          <h2 className="font-semibold">Tài khoản nhận chuyển khoản</h2>
          {settings.isPending && <p role="status" className="text-sm text-neutral-600">Đang tải…</p>}
          {settings.isError && <p role="alert" className="text-sm text-red-700">{errorMessage(settings.error)}</p>}
          {settings.isSuccess && <p className="mt-1 text-sm text-neutral-600">{bank
            ? `${bank.bankName} · ${bank.accountNumber} · ${bank.accountHolder}`
            : 'Thêm tài khoản ngân hàng để studio có thể tạo đơn chuyển khoản.'}</p>}
        </div>
        {settings.isError ? (
          <button type="button" className={btn.secondary} onClick={() => void settings.refetch()}>Thử lại</button>
        ) : (
          <button type="button" className={btn.secondary} disabled={settings.isPending} onClick={() => setSettingsOpen(true)}>
            {bank ? 'Sửa tài khoản nhận tiền' : 'Thêm tài khoản nhận tiền'}
          </button>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold tracking-tight">Giao dịch chuyển khoản</h2>
        <div role="group" aria-label="Lọc giao dịch" className="flex flex-wrap gap-2">
          {filters.map((value) => (
            <button key={value} type="button" className={chip(value === filter)} aria-pressed={value === filter} onClick={() => setFilter(value)}>
              {value === 'all' ? 'Tất cả' : transferLabels[value]}
              {value === 'PENDING' && pendingCount !== undefined && <span>{pendingCount}</span>}
            </button>
          ))}
        </div>
        {orders.isPending && <p role="status" className="text-sm text-neutral-600">Đang tải giao dịch…</p>}
        {orders.isError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
            {errorMessage(orders.error)}
            <button type="button" className={btn.secondary} onClick={() => void orders.refetch()}>Thử lại</button>
          </div>
        )}
        {orders.isSuccess && !visible.length && <p className="text-sm text-neutral-600">Chưa có giao dịch trong mục này.</p>}
        {visible.length > 0 && (
          <ul className="divide-y divide-neutral-100 rounded-panel border border-neutral-200 bg-white px-5">
            {visible.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="break-words font-semibold">{order.studio.name}</h3>
                    <TransferStatus status={order.status} />
                  </div>
                  <p className="text-sm text-neutral-700">{order.planName} · {formatVnd(order.amountVnd)}</p>
                  <p className="text-sm text-neutral-600"><span className="font-mono">{order.reference}</span> · {formatDate(order.createdAt)}</p>
                  {order.reviewedAt && <p className="break-words text-sm text-neutral-600">{formatDate(order.reviewedAt)} · {order.reviewerEmail}</p>}
                  {order.activatedUntil && <p className="text-sm text-neutral-600">Đã kích hoạt đến {formatDate(order.activatedUntil)}</p>}
                  {order.rejectionReason && <p className="break-words text-sm text-red-700">{order.rejectionReason}</p>}
                </div>
                {order.status === 'PENDING' && (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={btn.secondary} onClick={() => setDecision({ order, status: 'REJECTED' })}>Từ chối</button>
                    <button type="button" className={btn.primary} onClick={() => setDecision({ order, status: 'APPROVED' })}>Xác nhận</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog open={settingsOpen} title="Tài khoản nhận chuyển khoản" onClose={() => setSettingsOpen(false)} locked={save.isPending}>
        <form className="space-y-3" onSubmit={saveBank}>
          <label className="block text-sm font-medium">
            Ngân hàng <input required name="bankName" maxLength={100} className={`${input} mt-1`} defaultValue={bank?.bankName} />
          </label>
          <label className="block text-sm font-medium">
            Số tài khoản <input required name="accountNumber" inputMode="numeric" maxLength={30} className={`${input} mt-1`} defaultValue={bank?.accountNumber} />
          </label>
          <label className="block text-sm font-medium">
            Chủ tài khoản <input required name="accountHolder" maxLength={100} className={`${input} mt-1`} defaultValue={bank?.accountHolder} />
          </label>
          <p className="text-sm text-neutral-600">Thông tin này áp dụng cho các đơn tạo sau khi lưu.</p>
          <div className="flex justify-end gap-2">
            <button type="button" className={btn.secondary} disabled={save.isPending} onClick={() => setSettingsOpen(false)}>Đóng</button>
            <button type="submit" className={btn.primary} disabled={save.isPending}>{save.isPending ? 'Đang lưu…' : 'Lưu tài khoản'}</button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={decision !== null}
        title={decision?.status === 'APPROVED' ? 'Xác nhận đã nhận tiền' : 'Từ chối đơn chuyển khoản'}
        onClose={() => setDecision(null)}
        locked={review.isPending}
      >
        {decision && (
          <form className="space-y-3 text-sm" onSubmit={submitReview}>
            <p><strong>{decision.order.studio.name}</strong> · {decision.order.planName}</p>
            <dl className="space-y-1 rounded-panel bg-neutral-50 p-3">
              <div><dt className="inline text-neutral-600">Số tiền </dt><dd className="inline font-semibold">{formatVnd(decision.order.amountVnd)}</dd></div>
              <div><dt className="inline text-neutral-600">Nội dung </dt><dd className="inline font-mono font-semibold">{decision.order.reference}</dd></div>
              <div><dt className="inline text-neutral-600">Tài khoản nhận </dt><dd className="inline">{decision.order.bank.bankName} · {decision.order.bank.accountNumber} · {decision.order.bank.accountHolder}</dd></div>
            </dl>
            {decision.status === 'APPROVED' ? (
              <p className="text-neutral-700">Đối chiếu đã nhận đúng giao dịch trong tài khoản ngân hàng trước khi kích hoạt gói.</p>
            ) : (
              <label className="block font-medium">Lý do từ chối
                <textarea required name="reason" className={`${input} mt-1`} rows={3} maxLength={300} />
              </label>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className={btn.secondary} disabled={review.isPending} onClick={() => setDecision(null)}>Đóng</button>
              <button type="submit" className={decision.status === 'APPROVED' ? btn.primary : btn.danger} disabled={review.isPending}>
                {review.isPending ? 'Đang xử lý…' : decision.status === 'APPROVED' ? 'Xác nhận và kích hoạt' : 'Từ chối đơn'}
              </button>
            </div>
          </form>
        )}
      </Dialog>
    </main>
  );
}
