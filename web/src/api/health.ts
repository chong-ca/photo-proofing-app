import { healthResponseSchema, type HealthResponse } from '@proofing/shared';

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const res = await fetch('/api/health', signal ? { signal } : {});
  if (!res.ok) throw new Error(`API trả ${res.status}`);
  return healthResponseSchema.parse(await res.json());
}
