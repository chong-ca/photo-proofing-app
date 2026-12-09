import { randomBytes } from 'node:crypto';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  startOfVnMonth, type AdminTransferOrder, type BankTransferSettings, type CreateTransferRequest,
  type PublicPlan, type ReviewTransferRequest, type StudioBilling, type TransferOrder,
} from '@trap-anh/shared';
import { findDefaultPlan } from '../admin/default-plan.js';
import type { BankTransferOrder, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const bankSelection = { bankName: true, accountNumber: true, accountHolder: true } as const;
const withStudio = { studio: { select: { name: true, slug: true } } } as const;
type AdminOrderRow = Prisma.BankTransferOrderGetPayload<{ include: typeof withStudio }>;

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  getSettings(): Promise<BankTransferSettings | null> {
    return this.prisma.bankTransferSettings.findUnique({ where: { id: 1 }, select: bankSelection });
  }

  saveSettings(input: BankTransferSettings): Promise<BankTransferSettings> {
    return this.prisma.bankTransferSettings.upsert({
      where: { id: 1 }, create: { id: 1, ...input }, update: input, select: bankSelection,
    });
  }

  async summary(studioId: string, now = new Date()): Promise<StudioBilling> {
    return this.prisma.$transaction(async (tx) => {
      const studio = await tx.studio.findUniqueOrThrow({ where: { id: studioId }, include: { plan: true } });
      const expired = studio.planExpiresAt !== null && studio.planExpiresAt <= now;
      const currentPlan = expired ? await findDefaultPlan(tx) : studio.plan;
      const plans = await tx.plan.findMany({
        where: { isActive: true, priceVnd: { gt: 0 } },
        orderBy: [{ sortOrder: 'asc' }, { priceVnd: 'asc' }, { createdAt: 'asc' }],
      });
      const albumsThisMonth = await tx.album.count({ where: { studioId, createdAt: { gte: startOfVnMonth(now) } } });
      const bank = await tx.bankTransferSettings.findUnique({ where: { id: 1 }, select: { id: true } });
      const orders = await tx.bankTransferOrder.findMany({ where: { studioId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
      return {
        currentPlan: currentPlan ? toPublicPlan(currentPlan) : null,
        planExpiresAt: expired ? null : studio.planExpiresAt?.toISOString() ?? null,
        plans: plans.filter((plan) => plan.id !== studio.planId || studio.planExpiresAt !== null).map(toPublicPlan),
        albumsThisMonth,
        transferAvailable: bank !== null,
        orders: orders.map(toOrder),
      };
    }, { isolationLevel: 'RepeatableRead' });
  }

  async createOrder(studioId: string, input: CreateTransferRequest): Promise<TransferOrder> {
    return this.prisma.$transaction(async (tx) => {
      const studio = await lockStudio(tx, studioId);
      const existing = await tx.bankTransferOrder.findUnique({ where: { id: input.requestId }, include: { plan: true } });
      if (existing) {
        if (existing.studioId !== studioId || existing.plan.code !== input.planCode || existing.amountVnd !== input.priceVnd) {
          throw new ConflictException('Yêu cầu tạo đơn đã được sử dụng');
        }
        return toOrder(existing);
      }

      const pending = await tx.bankTransferOrder.findFirst({ where: { studioId, status: 'PENDING' }, include: { plan: true } });
      if (pending) {
        if (pending.plan.code === input.planCode) return toOrder(pending);
        throw new ConflictException('Studio đã có đơn chờ xác nhận. Vui lòng kiểm tra lịch sử thanh toán.');
      }

      // Khóa gói trong lúc ghi đơn để giá, trạng thái và khóa ngoại không đổi giữa hai thao tác.
      await tx.$queryRaw`SELECT id FROM plan WHERE code = ${input.planCode} FOR SHARE`;
      const plan = await tx.plan.findUnique({ where: { code: input.planCode } });
      if (!plan?.isActive || plan.priceVnd <= 0) throw new NotFoundException('Gói này hiện không bán');
      if (plan.priceVnd !== input.priceVnd) throw new ConflictException('Giá gói đã thay đổi. Vui lòng chọn lại gói.');
      if (studio.planId === plan.id && studio.planExpiresAt === null) {
        throw new ConflictException('Gói hiện tại của studio có hiệu lực không thời hạn');
      }
      const bank = await tx.bankTransferSettings.findUnique({ where: { id: 1 }, select: bankSelection });
      if (!bank) throw new ConflictException('Chưa có thông tin tài khoản nhận chuyển khoản');

      const order = await tx.bankTransferOrder.create({
        data: {
          id: input.requestId, studioId, planId: plan.id, planName: plan.name, amountVnd: plan.priceVnd,
          reference: `PP${randomBytes(8).toString('hex').toUpperCase()}`,
          ...bank,
        },
      });
      return toOrder(order);
    });
  }

  async listOrders(): Promise<AdminTransferOrder[]> {
    const orders = await this.prisma.bankTransferOrder.findMany({
      include: withStudio, orderBy: [{ status: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });
    return orders.map(toAdminOrder);
  }

  async reviewOrder(id: string, input: ReviewTransferRequest, reviewerEmail: string): Promise<AdminTransferOrder> {
    return this.prisma.$transaction(async (tx) => {
      const lookup = await tx.bankTransferOrder.findUnique({ where: { id }, select: { studioId: true } });
      if (!lookup) throw new NotFoundException('Không tìm thấy giao dịch');
      const studio = await lockStudio(tx, lookup.studioId);
      const order = await tx.bankTransferOrder.findUniqueOrThrow({ where: { id }, include: withStudio });
      if (order.status === input.status) return toAdminOrder(order);
      if (order.status !== 'PENDING') throw new ConflictException('Giao dịch đã được xử lý');

      const now = new Date();
      let activatedUntil: Date | null = null;
      if (input.status === 'APPROVED') {
        const expires = studio.planExpiresAt;
        const renewal = studio.planId === order.planId && expires !== null && expires > now;
        activatedUntil = addVietnamCalendarYear(renewal ? expires : now);
        // Nếu đã cấp cùng gói vô thời hạn sau khi lập đơn, giữ hiệu lực vô thời hạn.
        if (studio.planId === order.planId && expires === null) {
          activatedUntil = null;
        } else {
          await tx.studio.update({ where: { id: studio.id }, data: { planId: order.planId, planExpiresAt: activatedUntil } });
        }
      }
      const updated = await tx.bankTransferOrder.update({
        where: { id },
        data: {
          status: input.status, reviewedAt: now, reviewerEmail, activatedUntil,
          rejectionReason: input.status === 'REJECTED' ? input.reason : null,
        },
        include: withStudio,
      });
      return toAdminOrder(updated);
    });
  }
}

async function lockStudio(tx: Prisma.TransactionClient, studioId: string) {
  await tx.$queryRaw`SELECT id FROM studio WHERE id = ${studioId}::uuid FOR UPDATE`;
  return tx.studio.findUniqueOrThrow({
    where: { id: studioId }, select: { id: true, planId: true, planExpiresAt: true },
  });
}

function toPublicPlan({ code, name, priceVnd, albumsPerMonth }: PublicPlan): PublicPlan {
  return { code, name, priceVnd, albumsPerMonth };
}

function toOrder(row: BankTransferOrder): TransferOrder {
  return {
    id: row.id, planName: row.planName, amountVnd: row.amountVnd, reference: row.reference, status: row.status,
    bank: { bankName: row.bankName, accountNumber: row.accountNumber, accountHolder: row.accountHolder },
    createdAt: row.createdAt.toISOString(), reviewedAt: row.reviewedAt?.toISOString() ?? null,
    rejectionReason: row.rejectionReason, activatedUntil: row.activatedUntil?.toISOString() ?? null,
  };
}

function toAdminOrder(row: AdminOrderRow): AdminTransferOrder {
  return { ...toOrder(row), studio: row.studio, reviewerEmail: row.reviewerEmail };
}

function addVietnamCalendarYear(date: Date): Date {
  const offset = 7 * 60 * 60 * 1000;
  const local = new Date(date.getTime() + offset);
  const nextYear = local.getUTCFullYear() + 1;
  const month = local.getUTCMonth();
  const monthEnd = new Date(Date.UTC(nextYear, month + 1, 0)).getUTCDate();
  local.setUTCFullYear(nextYear, month, Math.min(local.getUTCDate(), monthEnd));
  return new Date(local.getTime() - offset);
}
