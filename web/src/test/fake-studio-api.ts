import { vi } from 'vitest';
import { albumSummarySchema, DEFAULT_COVER_POSITION, DEFAULT_TAG_PRESETS, selectAlbumCoverSchema } from '@trap-anh/shared';
import type { AlbumDetail, AlbumStatus, AlbumTemplate, Comment, SessionUser, StudioPhoto, StudioSettings } from '@trap-anh/shared';

/** Server studio giả trong bộ nhớ: cùng URL và mã lỗi với API thật cho các màn hình studio. */
export const PASSWORD = 'mat-khau-dung';

export function studioPhoto(n: number, over: Partial<StudioPhoto> = {}): StudioPhoto {
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    folderId: 'f1',
    fileName: `IMG_${String(n).padStart(4, '0')}.jpg`,
    width: 1200,
    height: 800,
    takenAt: null,
    createdAt: '2026-12-01T00:00:00Z',
    sizeBytes: 1000,
    kind: 'ORIGINAL',
    thumbUrl: `/t/${n}.webp`,
    previewUrl: `/p/${n}.webp`,
    pickedBy: [],
    commentCount: 0,
    edited: null,
    ...over,
  };
}

export function album(id: string, over: Partial<AlbumDetail> = {}): AlbumDetail {
  const photos = over.photos ?? [];
  return {
    id,
    code: `CODE-${id}`,
    title: `Album ${id}`,
    status: 'DRAFT',
    quota: null,
    gatePhotoCount: 0,
    tablePhotoCount: 0,
    selectionDeadline: null,
    storageExpiresAt: null,
    storageCleanup: null,
    allowDownload: true,
    hasPin: false,
    pin: null,
    lockedAt: null,
    publicToken: `tok-${id}`,
    photoCount: photos.length,
    pickedCount: photos.filter((p) => p.pickedBy.length > 0).length,
    editedCount: photos.filter((p) => p.edited).length,
    coverPhotoId: null,
    coverUrl: null,
    coverPosition: DEFAULT_COVER_POSITION,
    submittedAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    folders: [{ id: 'f1', name: 'Ảnh', sortOrder: 0 }],
    choosers: [],
    ...over,
    photos,
  };
}

const NEXT: Partial<Record<string, { from: AlbumStatus[]; to: AlbumStatus }>> = {
  send: { from: ['DRAFT'], to: 'SENT' },
  unlock: { from: ['SUBMITTED'], to: 'SELECTING' },
  'start-editing': { from: ['SUBMITTED'], to: 'EDITING' },
  deliver: { from: ['EDITING'], to: 'DELIVERED' },
};

export function createFakeStudioApi(opts: { loggedIn?: boolean; demoToken?: string; albums?: AlbumDetail[]; comments?: Comment[]; packages?: AlbumTemplate[] } = {}) {
  const user: SessionUser = {
    id: 'u1',
    email: 'owner@studio.vn',
    role: 'OWNER',
    studio: { id: 's1', name: 'Studio Ánh Dương', slug: 'anh-duong' },
  };
  const settings: StudioSettings = {
    name: user.studio.name,
    phone: null,
    address: null,
    website: null,
    email: null,
    primaryColor: null,
    logoUrl: null,
  };
  const state = {
    loggedIn: opts.loggedIn ?? true,
    demo: false,
    albums: new Map((opts.albums ?? []).map((a) => [a.id, structuredClone(a)])),
    comments: (opts.comments ?? []).map((comment) => ({ ...comment, resolved: false })),
    settings,
    nextCode: '261205-001',
    logoUploads: new Map<string, string>(),
    tags: Array.from<string>(DEFAULT_TAG_PRESETS),
    nextError: new Map<string, { status: number; message: string }>(),
  };
  const calls: { method: string; path: string; body: unknown }[] = [];

  const json = (body: unknown, status = 200) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fail = (status: number, message: string) => json({ statusCode: status, message }, status);
  // Schema summary bỏ các field chỉ có ở detail (photos, folders, choosers), giống server trả.
  const summary = (a: AlbumDetail) => albumSummarySchema.parse(a);
  const refreshCounts = (a: AlbumDetail) => {
    a.photoCount = a.photos.length;
    a.pickedCount = a.photos.filter((p) => p.pickedBy.length > 0).length;
    a.editedCount = a.photos.filter((p) => p.edited).length;
  };

  function handle(method: string, path: string, body: Record<string, unknown>): Response {
    const injected = state.nextError.get(`${method} ${path}`);
    if (injected) {
      state.nextError.delete(`${method} ${path}`);
      return fail(injected.status, injected.message);
    }
    // PUT thẳng lên S3 bằng presigned URL (logo).
    if (method === 'PUT' && path.startsWith('/studios/')) return new Response(null, { status: 200 });
    if (method === 'POST' && path === '/api/auth/login') {
      if (body.password !== PASSWORD) return fail(401, 'Email hoặc mật khẩu không đúng');
      state.loggedIn = true;
      return json(user);
    }
    if (method === 'POST' && path === '/api/auth/register') {
      state.loggedIn = true;
      return json({ ...user, studio: { ...user.studio, name: String(body.studioName) } }, 201);
    }
    if (method === 'POST' && path === '/api/auth/demo') {
      if (body.token !== opts.demoToken) return fail(401, 'Link xem thử không hợp lệ hoặc đã bị thu hồi');
      state.loggedIn = true;
      state.demo = true;
      return json({ ...user, demo: true });
    }
    if (!state.loggedIn) return fail(401, 'Cần đăng nhập');
    if (method === 'GET' && path === '/api/auth/me') return json({ ...user, studio: { ...user.studio, name: state.settings.name }, ...(state.demo ? { demo: true } : {}) });
    if (method === 'POST' && path === '/api/auth/logout') {
      state.loggedIn = false;
      return json(undefined, 204);
    }
    if (path === '/api/studio/notifications' && method === 'GET') {
      return json({ items: [], unreadCount: 0, nextCursor: null });
    }

    if (path === '/api/studio') {
      if (method === 'PATCH') {
        // Giống schema thật: chuỗi rỗng là xoá giá trị.
        for (const [k, v] of Object.entries(body)) Object.assign(state.settings, { [k]: v === '' ? null : v });
      }
      return json(state.settings);
    }
    if (path === '/api/studio/logo/upload' && method === 'POST') {
      const key = `studios/s1/logo/${state.logoUploads.size + 1}.png`;
      state.logoUploads.set(key, `https://s3.test/${key}?put`);
      return json({ key, url: state.logoUploads.get(key) });
    }
    if (path === '/api/studio/logo') {
      if (method === 'PUT') state.settings.logoUrl = `https://s3.test/${String(body.key)}`;
      if (method === 'DELETE') state.settings.logoUrl = null;
      return json(state.settings);
    }
    if (path === '/api/studio/tag-presets') {
      if (method === 'PUT') state.tags = body.labels as string[];
      return json({ labels: state.tags });
    }
    if (path === '/api/studio/album-templates' && method === 'GET') return json(opts.packages ?? []);

    if (path === '/api/albums/next-code' && method === 'GET') {
      const latest = [...state.albums.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))[0];
      return json({ code: state.nextCode, defaults: latest && {
        quota: latest.quota,
        selectionDeadline: latest.selectionDeadline,
        storageExpiresAt: latest.storageExpiresAt,
        allowDownload: latest.allowDownload,
        createdAt: latest.createdAt,
      } });
    }
    if (path === '/api/albums' && method === 'GET') return json([...state.albums.values()].map(summary));
    if (path === '/api/albums' && method === 'POST') {
      if ([...state.albums.values()].some((a) => a.code === body.code)) return fail(409, 'Mã album đã tồn tại trong studio');
      const id = `new-${state.albums.size + 1}`;
      const template = opts.packages?.find((entry) => entry.id === body.albumTemplateId);
      const created = album(id, {
        code: String(body.code),
        title: String(body.title),
        createdAt: new Date().toISOString(),
        allowDownload: body.allowDownload !== false,
        quota: (body.quota as number | null) ?? null,
        gatePhotoCount: (body.gatePhotoCount as number | undefined) ?? template?.gatePhotoCount ?? 0,
        tablePhotoCount: (body.tablePhotoCount as number | undefined) ?? template?.tablePhotoCount ?? 0,
        albumPackage: template ? { id: template.id, name: template.name, color: template.color, quota: template.quota, customized: body.quota !== template.quota } : null,
        hasPin: Boolean(body.pin),
        pin: (body.pin as string | null | undefined) ?? null,
        selectionDeadline: (body.selectionDeadline as string | null | undefined) ?? null,
        storageExpiresAt: (body.storageExpiresAt as string | null | undefined) ?? null,
      });
      state.albums.set(id, created);
      return json(created, 201);
    }

    const m = /^\/api\/albums\/([^/]+)(\/.*)?$/.exec(path);
    const a = m ? state.albums.get(m[1] ?? '') : undefined;
    if (!m || !a) return fail(404, 'Không tìm thấy album');
    const rest = m[2] ?? '';

    if (rest === '' && method === 'GET') return json(a);
    if (rest === '/cover' && method === 'PATCH') {
      const input = selectAlbumCoverSchema.parse(body);
      const photo = a.photos.find((p) => p.id === input.coverPhotoId);
      if (!photo) return fail(404, 'Không tìm thấy ảnh');
      a.coverPhotoId = photo.id;
      a.coverUrl = photo.previewUrl;
      a.coverPosition = input.coverPosition ?? DEFAULT_COVER_POSITION;
      return json({ coverPhotoId: a.coverPhotoId, coverUrl: a.coverUrl, coverPosition: a.coverPosition });
    }
    if (rest === '' && method === 'PATCH') {
      if ('coverPhotoId' in body) a.coverPhotoId = body.coverPhotoId as string | null;
      for (const k of ['code', 'title', 'quota', 'gatePhotoCount', 'tablePhotoCount', 'allowDownload', 'selectionDeadline', 'storageExpiresAt'] as const) {
        if (k in body) (a as Record<string, unknown>)[k] = body[k];
      }
      if ('albumTemplateId' in body) {
        const template = opts.packages?.find((entry) => entry.id === body.albumTemplateId);
        a.albumPackage = template ? { id: template.id, name: template.name, color: template.color, quota: template.quota, customized: false } : null;
      }
      if (a.albumPackage) a.albumPackage.customized = a.quota !== a.albumPackage.quota;
      if ('pin' in body) {
        a.hasPin = body.pin !== null;
        a.pin = (body.pin as string | null) ?? null;
      }
      return json(a);
    }
    if (rest === '' && method === 'DELETE') {
      state.albums.delete(a.id);
      return json(undefined, 204);
    }
    if (rest === '/lock' && method === 'POST') {
      if (a.status !== 'SENT' && a.status !== 'SELECTING') return fail(409, 'Chỉ khoá được album đang gửi khách chọn');
      if (a.lockedAt) return fail(409, 'Album đang bị khoá');
      a.lockedAt = '2026-12-05T03:00:00.000Z';
      return json(a);
    }
    if (rest === '/unlock' && method === 'POST' && a.lockedAt && (a.status === 'SENT' || a.status === 'SELECTING')) {
      a.lockedAt = null;
      return json(a);
    }
    const action = NEXT[rest.slice(1)];
    if (action && method === 'POST') {
      if (!action.from.includes(a.status)) return fail(409, 'Không chuyển được trạng thái');
      if (rest === '/send' && a.photos.length === 0) return fail(422, 'Album chưa có ảnh nào để gửi');
      if (rest === '/deliver' && a.editedCount === 0) return fail(422, 'Chưa có ảnh chỉnh sửa nào để giao');
      a.status = action.to;
      return json(a);
    }
    if (rest === '/drive-imports' && method === 'GET') return json({ enabled: false, job: null });
    if (rest === '/comments' && method === 'GET') return json(state.comments.filter((c) => a.photos.some((p) => p.id === c.photoId)));
    const resolution = /^\/comments\/([^/]+)\/resolution$/.exec(rest);
    if (resolution && method === 'PATCH') {
      const comment = state.comments.find((c) =>
        c.id === resolution[1] && c.author.kind === 'chooser' && a.photos.some((photo) => photo.id === c.photoId));
      if (!comment) return fail(404, 'Không tìm thấy góp ý của khách');
      comment.resolved = body.resolved === true;
      return json(undefined, 204);
    }
    const reply = /^\/photos\/([^/]+)\/comments$/.exec(rest);
    if (reply && method === 'POST') {
      const c: Comment = {
        id: `cm-${state.comments.length + 1}`,
        photoId: reply[1] ?? '',
        author: { kind: 'studio', id: 'u1', name: state.settings.name },
        body: (body.body as string | undefined) ?? null,
        tags: [],
        drawing: null,
        createdAt: '2026-12-03T03:00:00.000Z',
        mine: true,
      };
      state.comments.push({ ...c, resolved: false });
      const photo = a.photos.find((p) => p.id === c.photoId);
      if (photo) photo.commentCount++;
      return json(c, 201);
    }
    const delPhoto = /^\/photos\/([^/]+)$/.exec(rest);
    if (delPhoto && method === 'DELETE') {
      a.photos = a.photos.filter((p) => p.id !== delPhoto[1]);
      refreshCounts(a);
      return json(undefined, 204);
    }
    return fail(404, `Fake studio API chưa hỗ trợ ${method} ${path}`);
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
