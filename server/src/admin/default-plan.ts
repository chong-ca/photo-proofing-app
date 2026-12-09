import type { Prisma } from '../generated/prisma/client.js';

/**
 * Gói studio mới nhận khi đăng ký, và gói studio rơi về khi gói trả phí hết hạn.
 * orderBy để kết quả ổn định nếu lỡ có hai gói cùng được đánh dấu mặc định.
 */
export function findDefaultPlan(db: Prisma.TransactionClient) {
  return db.plan.findFirst({
    where: { isDefault: true, isActive: true },
    orderBy: { createdAt: 'asc' },
    select: { id: true, code: true, name: true, priceVnd: true, albumsPerMonth: true },
  });
}
