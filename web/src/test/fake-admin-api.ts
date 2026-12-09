import { vi } from 'vitest';
import type { AdminStudio, AdminUser, Plan } from '@trap-anh/shared';

/** Server quản trị giả trong bộ nhớ: cùng URL và mã lỗi với API thật cho các màn hình /admin và bảng giá. */
export const ADMIN_PASSWORD = 'mat-khau-admin';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function plan(n: number, over: Partial<Plan> = {}): Plan {
  return {
    id: uuid(n),
    code: `plan-${n}`,
    name: `Gói ${n}`,
    priceVnd: 0,
    albumsPerMonth: null,
    isActive: true,
    isDefault: false,
    sortOrder: n,
    studioCount: 0,
    ...over,
  };
}

export function adminStudio(n: number, over: Partial<AdminStudio> = {}): AdminStudio {
  return {
    id: uuid(100 + n),
    name: `Studio ${n}`,
    slug: `studio-${n}`,
    ownerEmail: `owner${n}@studio.vn`,
    plan: null,
    planExpiresAt: null,
    suspendedAt: null,
    albumCount: 0,
    albumsThisMonth: 0,
    photoCount: 0,
    storageBytes: 0,
    createdAt: '2026-12-01T00:00:00.000Z',
    ...over,
  };
}

export function createFakeAdminApi(opts: { loggedIn?: boolean; plans?: Plan[]; studios?: AdminStudio[] } = {}) {
  const admin: AdminUser = { id: 'adm1', email: 'admin@proofing.local' };
  const state = {
    loggedIn: opts.loggedIn ?? true,
    plans: structuredClone(opts.plans ?? []),
    studios: structuredClone(opts.studios ?? []),
    nextError: new Map<string, { status: number; message: string }>(),
  };
  const calls: { method: string; path: string; body: Record<string, unknown> }[] = [];

  const json = (body: unknown, status = 200) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fail = (status: number, message: string) => json({ statusCode: status, message }, status);
  const withCounts = (p: Plan): Plan => ({ ...p, studioCount: state.studios.filter((s) => s.plan?.id === p.id).length });

  function handle(method: string, path: string, body: Record<string, unknown>): Response {
    const injected = state.nextError.get(`${method} ${path}`);
    if (injected) {
      state.nextError.delete(`${method} ${path}`);
      return fail(injected.status, injected.message);
    }
    if (method === 'GET' && path === '/api/public/plans') {
      return json(
        state.plans
          .filter((p) => p.isActive)
          .map((p) => ({ code: p.code, name: p.name, priceVnd: p.priceVnd, albumsPerMonth: p.albumsPerMonth })),
      );
    }
    if (method === 'POST' && path === '/api/admin/auth/login') {
      if (body.password !== ADMIN_PASSWORD) return fail(401, 'Email hoặc mật khẩu không đúng');
      state.loggedIn = true;
      return json(admin);
    }
    if (!state.loggedIn) return fail(401, 'Cần đăng nhập quản trị');
    if (method === 'GET' && path === '/api/admin/auth/me') return json(admin);
    if (method === 'POST' && path === '/api/admin/auth/logout') {
      state.loggedIn = false;
      return json(undefined, 204);
    }

    if (method === 'GET' && path === '/api/admin/overview') {
      return json({
        studioCount: state.studios.length,
        suspendedStudioCount: state.studios.filter((s) => s.suspendedAt).length,
        newStudioCount: state.studios.length,
        albumCount: state.studios.reduce((sum, s) => sum + s.albumCount, 0),
        photoCount: state.studios.reduce((sum, s) => sum + s.photoCount, 0),
        storageBytes: state.studios.reduce((sum, s) => sum + s.storageBytes, 0),
      });
    }

    if (method === 'GET' && path === '/api/admin/studios') return json(state.studios);
    const studioMatch = /^\/api\/admin\/studios\/([^/]+)$/.exec(path);
    if (studioMatch && method === 'PATCH') {
      const studio = state.studios.find((s) => s.id === studioMatch[1]);
      if (!studio) return fail(404, 'Không tìm thấy studio');
      if ('planId' in body) {
        const found = state.plans.find((p) => p.id === body.planId);
        if (body.planId !== null && !found) return fail(422, 'Gói không tồn tại');
        studio.plan = found ? { id: found.id, name: found.name } : null;
      }
      if ('planExpiresAt' in body) studio.planExpiresAt = typeof body.planExpiresAt === 'string' ? body.planExpiresAt : null;
      if (studio.plan === null) studio.planExpiresAt = null;
      if ('suspended' in body) studio.suspendedAt = body.suspended ? (studio.suspendedAt ?? '2026-12-05T03:00:00.000Z') : null;
      return json(studio);
    }

    if (method === 'GET' && path === '/api/admin/plans') return json(state.plans.map(withCounts));
    if (method === 'POST' && path === '/api/admin/plans') {
      if (state.plans.some((p) => p.code === body.code)) return fail(409, 'Mã gói đã tồn tại');
      if (body.isDefault) for (const p of state.plans) p.isDefault = false;
      const created = plan(state.plans.length + 50, {
        code: String(body.code),
        name: String(body.name),
        priceVnd: typeof body.priceVnd === 'number' ? body.priceVnd : 0,
        albumsPerMonth: typeof body.albumsPerMonth === 'number' ? body.albumsPerMonth : null,
        isActive: body.isActive !== false,
        isDefault: body.isDefault === true,
        sortOrder: typeof body.sortOrder === 'number' ? body.sortOrder : 0,
      });
      state.plans.push(created);
      return json(withCounts(created), 201);
    }
    const planMatch = /^\/api\/admin\/plans\/([^/]+)$/.exec(path);
    const target = planMatch ? state.plans.find((p) => p.id === planMatch[1]) : undefined;
    if (planMatch && !target) return fail(404, 'Không tìm thấy gói');
    if (target && method === 'PATCH') {
      if (body.isDefault) for (const p of state.plans) p.isDefault = false;
      Object.assign(target, body);
      if (target.isDefault && !target.isActive) return fail(422, 'Gói mặc định phải đang bật');
      return json(withCounts(target));
    }
    if (target && method === 'DELETE') {
      if (target.isDefault) return fail(409, 'Không xoá được gói mặc định');
      if (withCounts(target).studioCount > 0) return fail(409, 'Gói đang có studio sử dụng');
      state.plans = state.plans.filter((p) => p.id !== target.id);
      return json(undefined, 204);
    }
    return fail(404, `Fake admin API chưa hỗ trợ ${method} ${path}`);
  }

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, 'http://localhost');
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    calls.push({ method, path: url.pathname, body });
    await Promise.resolve();
    return handle(method, url.pathname, body);
  });

  return {
    state,
    calls,
    fetchMock,
    failNext: (key: string, status: number, message: string) => state.nextError.set(key, { status, message }),
    callsTo: (method: string, path: string) => calls.filter((c) => c.method === method && c.path === path),
  };
}
