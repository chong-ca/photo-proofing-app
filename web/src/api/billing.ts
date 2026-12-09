import {
  adminTransferOrderSchema, bankTransferSettingsSchema, studioBillingSchema, transferOrderSchema,
  type BankTransferSettings, type CreateTransferRequest, type ReviewTransferRequest,
} from '@trap-anh/shared';
import { z } from 'zod';
import { api } from './http';

const studioPath = '/api/studio/billing';
const adminPath = '/api/admin/payments';
const settingsSchema = z.object({ bank: bankTransferSettingsSchema.nullable() });

export const studioBillingKey = ['studio-billing'] as const;
export const adminOrdersKey = ['admin-payment-orders'] as const;
export const bankSettingsKey = ['admin-bank-settings'] as const;

export const billingApi = {
  studio: (signal?: AbortSignal) => api(studioPath, { schema: studioBillingSchema, signal }),
  create: (body: CreateTransferRequest) =>
    api(`${studioPath}/orders`, { method: 'POST', schema: transferOrderSchema, body }),
  orders: (signal?: AbortSignal) => api(adminPath, { schema: adminTransferOrderSchema.array(), signal }),
  settings: (signal?: AbortSignal) => api(`${adminPath}/settings`, { schema: settingsSchema, signal }),
  saveSettings: (body: BankTransferSettings) =>
    api(`${adminPath}/settings`, { method: 'PUT', schema: bankTransferSettingsSchema, body }),
  review: (id: string, body: ReviewTransferRequest) =>
    api(`${adminPath}/${id}/review`, { method: 'PUT', schema: adminTransferOrderSchema, body }),
};
