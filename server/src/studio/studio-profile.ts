import type { StudioSettings } from '@proofing/shared';
import type { Studio } from '../generated/prisma/client.js';
import type { StorageService } from '../storage/storage.service.js';

export function studioLogoPrefix(studioId: string): string {
  return `studios/${studioId}/logo/`;
}

/** Thông tin nhận diện studio: studio xem trong cài đặt, khách thấy trên trang album. */
export async function toStudioProfile(storage: StorageService, studio: Studio): Promise<StudioSettings> {
  return {
    name: studio.name,
    phone: studio.phone,
    address: studio.address,
    website: studio.website,
    email: studio.contactEmail,
    primaryColor: studio.primaryColor,
    logoUrl: studio.logoKey ? await storage.presignGet(studio.logoKey) : null,
  };
}
