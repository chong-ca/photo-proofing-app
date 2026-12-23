import { useState } from 'react';
import { CardIcon, CopyIcon, UndoIcon } from '../ui/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PublicPlan, TransferOrder } from '@trap-anh/shared';
import { billingApi, studioBillingKey } from '../api/billing';
import { errorMessage } from '../api/http';
import { btn } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { formatCount, formatDate, formatVnd } from '../ui/format';
import { TransferStatus } from '../ui/TransferStatus';
import { useToast } from '../ui/toast';

export function BillingPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const [selection, setSelection] = useState<{ plan: PublicPlan; requestId: string } | null>(null);
  const billing = useQuery({
    queryKey: studioBillingKey,
    queryFn: ({ signal }) => billingApi.studio(signal),
    refetchInterval: (query) => query.state.data?.orders.some((order) => order.status === 'PENDING') ? 15_000 : false,
  });
  const create = useMutation({
    mutationFn: billingApi.create,
    onSuccess: async () => {
      setSelection(null);
      await qc.invalidateQueries({ queryKey: studioBillingKey });
    },
    onError: (error) => {
      toast(errorMessage(error), 'error');
      void qc.invalidateQueries({ queryKey: studioBillingKey });
    },
  });

  const data = billing.data;
  const pending = data?.orders.find((order) => order.status === 'PENDING');
  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8">
      <h1 className="text-3xl font-semibold tracking-tight text-neutral-900">Gói &amp; thanh toán</h1>
      {billing.isPending && <p role="status" className="text-sm text-neutral-600">Đang tải thông tin gói…</p>}
      {billing.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
          {errorMessage(billing.error)}
          <button type="button" className={btn.secondary} onClick={() => void billing.refetch()}><UndoIcon width={16} height={16} /> Thử lại</button>
        </div>
      )}
      {data && (
        <>
          <section className="rounded-panel border border-neutral-200 bg-surface p-5 sm:p-6">
            <h2 data-studio-guide="billing-current" className="text-sm font-medium text-neutral-600">Gói hiện tại</h2>
            <p className="mt-1 text-xl font-semibold">{data.currentPlan?.name ?? 'Chưa gán gói'}</p>
            <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-neutral-600">
              <span>
                {formatCount(data.albumsThisMonth)}
                {data.currentPlan?.albumsPerMonth != null && ` / ${formatCount(data.currentPlan.albumsPerMonth)}`} album trong tháng
              </span>
              {data.currentPlan?.albumsPerMonth == null && <span>Không giới hạn album</span>}
              {data.planExpiresAt && <span>Hết hạn {formatDate(data.planExpiresAt)}</span>}
            </div>
          </section>

          {pending && <TransferInstructions order={pending} />}
          {(!pending || data.plans.length > 0) && (
            <section className="space-y-3">
              <h2 data-studio-guide="billing-plans" className="text-xl font-semibold tracking-tight">Chọn gói</h2>
              {!data.transferAvailable && <p role="status" className="text-sm text-amber-900">Chuyển khoản chưa mở. Vui lòng liên hệ quản trị viên.</p>}
              {pending && <p className="text-sm text-neutral-600">Đơn hiện tại cần được xử lý trước khi tạo đơn mới.</p>}
              {!data.plans.length && <p className="text-sm text-neutral-600">Hiện chưa có gói trả phí để chọn.</p>}
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.plans.map((plan) => (
                  <li key={plan.code} className="flex flex-col gap-2 rounded-panel border border-neutral-200 bg-surface p-5">
                    <h3 className="font-semibold">{plan.name}</h3>
                    <p className="text-2xl font-semibold">{formatVnd(plan.priceVnd)} <span className="text-sm font-normal text-neutral-600">/ năm</span></p>
                    <p className="mb-2 text-sm text-neutral-600">
                      {plan.albumsPerMonth === null ? 'Không giới hạn album' : `${formatCount(plan.albumsPerMonth)} album mỗi tháng`}
                    </p>
                    <button
                      type="button"
                      className={`${btn.primary} mt-auto self-start`}
                      disabled={Boolean(pending) || !data.transferAvailable || create.isPending}
                      onClick={() => setSelection({ plan, requestId: crypto.randomUUID() })}
                    >
                      <CardIcon width={16} height={16} /> {data.currentPlan?.code === plan.code && data.planExpiresAt ? 'Gia hạn' : 'Chọn gói'} {plan.name}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="space-y-3">
            <h2 data-studio-guide="billing-history" className="text-xl font-semibold tracking-tight">Lịch sử thanh toán</h2>
            {!data.orders.length ? <p className="text-sm text-neutral-600">Chưa có giao dịch.</p> : (
              <ul className="divide-y divide-neutral-100 rounded-panel border border-neutral-200 bg-surface px-5">
                {data.orders.map((order) => (
                  <li key={order.id} className="flex flex-wrap justify-between gap-x-4 gap-y-2 py-4">
                    <div>
                      <p className="font-medium">{order.planName} · {formatVnd(order.amountVnd)}</p>
                      <p className="text-sm text-neutral-600">{order.reference} · {formatDate(order.createdAt)}</p>
                      {order.activatedUntil && <p className="text-sm text-neutral-600">Đã kích hoạt đến {formatDate(order.activatedUntil)}</p>}
                      {order.rejectionReason && <p className="break-words text-sm text-red-700">{order.rejectionReason}</p>}
                    </div>
                    <div><TransferStatus status={order.status} /></div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
      <ConfirmDialog
        open={selection !== null}
        title={`Chọn gói ${selection?.plan.name ?? ''}`}
        confirmLabel="Tạo đơn chuyển khoản"
        confirmIcon={<CardIcon width={16} height={16} />}
        busy={create.isPending}
        onCancel={() => setSelection(null)}
        onConfirm={() => selection && create.mutate({ requestId: selection.requestId, planCode: selection.plan.code, priceVnd: selection.plan.priceVnd })}
      >
        {selection && (
          <div className="space-y-2">
            <p><strong>{formatVnd(selection.plan.priceVnd)}</strong> cho một năm. Gói có hiệu lực sau khi quản trị viên xác nhận đã nhận tiền.</p>
            {data?.planExpiresAt && data.currentPlan && (
              <p>{data.currentPlan.code === selection.plan.code
                ? 'Một năm sẽ được cộng vào hạn hiện tại nếu gói còn hiệu lực lúc xác nhận.'
                : 'Gói mới sẽ thay thế gói đang dùng và bắt đầu một năm từ lúc xác nhận.'}</p>
            )}
          </div>
        )}
      </ConfirmDialog>
    </main>
  );
}

function TransferInstructions({ order }: { order: TransferOrder }) {
  const toast = useToast();
  async function copyReference() {
    try {
      await navigator.clipboard.writeText(order.reference);
      toast('Đã sao chép nội dung chuyển khoản');
    } catch {
      toast('Hãy chọn và sao chép nội dung chuyển khoản bên dưới.', 'error');
    }
  }

  return (
    <section className="rounded-panel border border-neutral-200 bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold tracking-tight">Thông tin chuyển khoản</h2>
        <TransferStatus status={order.status} />
      </div>
      <p className="mt-2 text-sm text-neutral-600">Chuyển đúng số tiền và nội dung bên dưới. Quản trị viên sẽ đối chiếu rồi kích hoạt gói {order.planName}.</p>
      <dl className="mt-4 grid gap-4 rounded-panel bg-neutral-50 p-4 text-sm sm:grid-cols-2">
        <div><dt className="text-neutral-600">Ngân hàng</dt><dd className="font-semibold">{order.bank.bankName}</dd></div>
        <div><dt className="text-neutral-600">Số tài khoản</dt><dd className="select-all font-mono font-semibold">{order.bank.accountNumber}</dd></div>
        <div><dt className="text-neutral-600">Chủ tài khoản</dt><dd className="font-semibold">{order.bank.accountHolder}</dd></div>
        <div><dt className="text-neutral-600">Số tiền</dt><dd className="font-semibold">{formatVnd(order.amountVnd)}</dd></div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-3 sm:col-span-2">
          <div><dt className="text-neutral-600">Nội dung chuyển khoản</dt><dd className="select-all font-mono font-semibold">{order.reference}</dd></div>
          <button type="button" className={btn.secondary} onClick={() => void copyReference()}><CopyIcon width={16} height={16} /> Sao chép nội dung</button>
        </div>
      </dl>
    </section>
  );
}
