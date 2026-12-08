import { ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { z } from 'zod';
import type { createPlanRequestSchema, Plan, PublicPlan, updatePlanRequestSchema } from '@proofing/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { isUniqueViolation } from '../common/prisma-errors.js';

type CreateInput = z.output<typeof createPlanRequestSchema>;
type UpdateInput = z.output<typeof updatePlanRequestSchema>;

const withStudioCount = { _count: { select: { studios: true } } } satisfies Prisma.PlanInclude;
type PlanRow = Prisma.PlanGetPayload<{ include: typeof withStudioCount }>;

const ORDER: Prisma.PlanOrderByWithRelationInput[] = [{ sortOrder: 'asc' }, { priceVnd: 'asc' }, { createdAt: 'asc' }];

@Injectable()
export class PlansService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<Plan[]> {
    const rows = await this.prisma.plan.findMany({ include: withStudioCount, orderBy: ORDER });
    return rows.map(toPlan);
  }

  async listPublic(): Promise<PublicPlan[]> {
    const rows = await this.prisma.plan.findMany({ where: { isActive: true }, orderBy: ORDER });
    return rows.map((p) => ({ code: p.code, name: p.name, priceVnd: p.priceVnd, albumsPerMonth: p.albumsPerMonth }));
  }

  async create(input: CreateInput): Promise<Plan> {
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        if (input.isDefault) await tx.plan.updateMany({ where: { isDefault: true }, data: { isDefault: false } });
        return tx.plan.create({ data: input, include: withStudioCount });
      });
      return toPlan(row);
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictException('Mã gói đã tồn tại');
      throw err;
    }
  }

  async update(id: string, input: UpdateInput): Promise<Plan> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.plan.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Không tìm thấy gói');

      // Schema chỉ thấy phần được gửi: kiểm lại trên giá trị sau khi gộp với bản đang lưu.
      const isDefault = input.isDefault ?? current.isDefault;
      const isActive = input.isActive ?? current.isActive;
      if (isDefault && !isActive) throw new UnprocessableEntityException('Gói mặc định phải đang bật');

      if (input.isDefault === true) {
        await tx.plan.updateMany({ where: { isDefault: true, id: { not: id } }, data: { isDefault: false } });
      }
      const data: Prisma.PlanUpdateInput = {};
      if (input.name !== undefined) data.name = input.name;
      if (input.priceVnd !== undefined) data.priceVnd = input.priceVnd;
      if (input.albumsPerMonth !== undefined) data.albumsPerMonth = input.albumsPerMonth;
      if (input.isActive !== undefined) data.isActive = input.isActive;
      if (input.isDefault !== undefined) data.isDefault = input.isDefault;
      if (input.sortOrder !== undefined) data.sortOrder = input.sortOrder;
      return tx.plan.update({ where: { id }, data, include: withStudioCount });
    });
    return toPlan(row);
  }

  async remove(id: string): Promise<void> {
    const current = await this.prisma.plan.findUnique({ where: { id }, include: withStudioCount });
    if (!current) throw new NotFoundException('Không tìm thấy gói');
    if (current.isDefault) throw new ConflictException('Không xoá được gói mặc định. Hãy chọn gói khác làm mặc định trước.');
    if (current._count.studios > 0) {
      throw new ConflictException(`Còn ${current._count.studios} studio đang dùng gói này. Hãy chuyển gói cho các studio đó trước.`);
    }
    try {
      await this.prisma.plan.delete({ where: { id } });
    } catch (err) {
      // Studio vừa được gán gói này giữa lúc kiểm và lúc xoá: khoá ngoại Restrict chặn lại.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        throw new ConflictException('Còn studio đang dùng gói này');
      }
      throw err;
    }
  }
}

function toPlan(row: PlanRow): Plan {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    priceVnd: row.priceVnd,
    albumsPerMonth: row.albumsPerMonth,
    isActive: row.isActive,
    isDefault: row.isDefault,
    sortOrder: row.sortOrder,
    studioCount: row._count.studios,
  };
}
