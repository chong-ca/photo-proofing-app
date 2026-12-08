import {
  adminOverviewSchema,
  adminStudioSchema,
  adminUserSchema,
  planSchema,
  publicPlanSchema,
  type AdminLoginRequest,
  type CreatePlanRequest,
  type UpdateAdminStudioRequest,
  type UpdatePlanRequest,
} from '@proofing/shared';
import { api } from './http';

const studioList = { parse: (data: unknown) => adminStudioSchema.array().parse(data) };
const planList = { parse: (data: unknown) => planSchema.array().parse(data) };
const publicPlanList = { parse: (data: unknown) => publicPlanSchema.array().parse(data) };

export const adminMeKey = ['admin-me'] as const;
export const adminOverviewKey = ['admin-overview'] as const;
export const adminStudiosKey = ['admin-studios'] as const;
export const adminPlansKey = ['admin-plans'] as const;
export const publicPlansKey = ['public-plans'] as const;

export const adminApi = {
  me: (signal?: AbortSignal) => api('/api/admin/auth/me', { schema: adminUserSchema, signal }),
  login: (body: AdminLoginRequest) => api('/api/admin/auth/login', { method: 'POST', body, schema: adminUserSchema }),
  logout: () => api('/api/admin/auth/logout', { method: 'POST' }),

  overview: (signal?: AbortSignal) => api('/api/admin/overview', { schema: adminOverviewSchema, signal }),
  studios: (signal?: AbortSignal) => api('/api/admin/studios', { schema: studioList, signal }),
  updateStudio: (id: string, body: UpdateAdminStudioRequest) =>
    api(`/api/admin/studios/${id}`, { method: 'PATCH', body, schema: adminStudioSchema }),

  plans: (signal?: AbortSignal) => api('/api/admin/plans', { schema: planList, signal }),
  createPlan: (body: CreatePlanRequest) => api('/api/admin/plans', { method: 'POST', body, schema: planSchema }),
  updatePlan: (id: string, body: UpdatePlanRequest) => api(`/api/admin/plans/${id}`, { method: 'PATCH', body, schema: planSchema }),
  deletePlan: (id: string) => api(`/api/admin/plans/${id}`, { method: 'DELETE' }),
};

/** Bảng giá trên trang giới thiệu: không cần đăng nhập. */
export const publicPlans = (signal?: AbortSignal) => api('/api/public/plans', { schema: publicPlanList, signal });
