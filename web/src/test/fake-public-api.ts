import { vi } from 'vitest';
import { DEFAULT_COVER_POSITION } from '@trap-anh/shared';
import type { Comment, PrintMark, PrintSelection, PublicAlbum, PublicPhoto } from '@trap-anh/shared';

/**
 * Server giả trong bộ nhớ cho test giao diện khách: cùng URL, cùng mã lỗi với API thật
 * (PIN 401/429, chưa khai tên 401, quota chặn lúc chốt 422, khoá 423), để test đi đúng luồng người dùng.
 */
export interface FakeOptions {
  photoCount?: number;
  quota?: number | null;
  gatePhotoCount?: number;
  tablePhotoCount?: number;
  pin?: string | null;
  closedReason?: PublicAlbum['closedReason'];
  selectionDeadline?: string | null;
  storageExpiresAt?: string | null;
  choosers?: { id: string; displayName: string }[];
  picks?: Record<string, string[]>;
  tagPresets?: string[];
  folders?: { id: string; name: string }[];
  /** Album đã giao: ảnh 1 có bản chỉnh sửa, chọn ảnh đã đóng. */
  delivered?: boolean;
  allowDownload?: boolean;
  photoWidth?: number;
  emailNotificationsEnabled?: boolean;
  studio?: Partial<PublicAlbum['studio']>;
}

export const TOKEN = 'tok-123';

export function photoId(n: number): string {
  return `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
}

export function createFakeApi(opts: FakeOptions = {}) {
  const folders = (opts.folders ?? [{ id: 'f1', name: 'Ảnh' }]).map((f, i) => ({ ...f, sortOrder: i }));
  const photos: PublicPhoto[] = Array.from({ length: opts.photoCount ?? 4 }, (_, i) => ({
    id: photoId(i + 1),
    folderId: folders[i % folders.length]?.id ?? 'f1',
    fileName: `IMG_${String(i + 1).padStart(4, '0')}.jpg`,
    width: opts.photoWidth ?? 1200,
    height: 800,
    takenAt: new Date(Date.UTC(2026, 4, 1, i)).toISOString(),
    createdAt: new Date(Date.UTC(2026, 4, 2, i)).toISOString(),
    kind: 'ORIGINAL',
    thumbUrl: `/thumb/${i + 1}.webp`,
    previewUrl: `/preview/${i + 1}.webp`,
    mobilePreviewUrl: `/mobile-preview/${i + 1}.webp`,
    pickedBy: [],
    commentCount: 0,
    edited:
      opts.delivered && i === 0
        ? { fileName: `IMG_0001.jpg`, thumbUrl: '/edited/thumb/1.webp', previewUrl: '/edited/preview/1.webp', mobilePreviewUrl: '/edited/mobile-preview/1.webp' }
        : null,
  }));
  const state = {
    choosers: [...(opts.choosers ?? [])],
    me: null as string | null,
    picks: new Map<string, Set<string>>(photos.map((p) => [p.id, new Set(opts.picks?.[p.id] ?? [])])),
    printSelection: { gatePhotoIds: [], tablePhotoIds: [] } as PrintSelection,
    comments: [] as (Comment & { chooserId: string })[],
    closedReason: opts.delivered ? 'finished' : (opts.closedReason ?? null),
    pinOk: !opts.pin,
    failures: 0,
    /** Lần gọi tới khớp key thì trả lỗi này thay vì xử lý (mô phỏng race với người khác). */
    nextError: new Map<string, { status: number; body: Record<string, unknown> }>(),
  };
  const calls: { method: string; path: string; body: unknown }[] = [];
  const holds = new Map<string, Promise<void>>();

  const pickedCount = () => [...state.picks.values()].filter((s) => s.size > 0).length;

  const view = (): PublicAlbum => ({
    title: 'Cưới Trang & Tín',
    studio: {
      name: 'Studio Demo',
      phone: null,
      address: null,
      website: null,
      email: null,
      primaryColor: null,
      logoUrl: null,
      ...opts.studio,
    },
    status: opts.delivered ? 'DELIVERED' : state.closedReason === 'submitted' ? 'SUBMITTED' : 'SELECTING',
    quota: opts.quota ?? null,
    gatePhotoCount: opts.gatePhotoCount ?? 0,
    tablePhotoCount: opts.tablePhotoCount ?? 0,
    selectionDeadline: opts.selectionDeadline ?? null,
    storageExpiresAt: opts.storageExpiresAt ?? null,
    allowDownload: opts.allowDownload ?? true,
    emailNotificationsEnabled: opts.emailNotificationsEnabled ?? false,
    coverUrl: null,
    coverPosition: DEFAULT_COVER_POSITION,
    pickedCount: pickedCount(),
    selectionOpen: state.closedReason === null,
    closedReason: state.closedReason,
    folders,
    photos: photos.map((p) => ({
      ...p,
      pickedBy: [...(state.picks.get(p.id) ?? [])],
      gatePrint: state.printSelection.gatePhotoIds.includes(p.id),
      tablePrint: state.printSelection.tablePhotoIds.includes(p.id),
      commentCount: state.comments.filter((c) => c.photoId === p.id).length,
    })),
    tagPresets: opts.tagPresets ?? [],
    choosers: state.choosers,
    me: state.choosers.find((c) => c.id === state.me) ?? null,
  });

  const json = (body: unknown, status = 200) =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  const fail = (status: number, message: string, extra: Record<string, unknown> = {}) =>
    json({ statusCode: status, message, ...extra }, status);

  function handle(method: string, path: string, body: Record<string, unknown>): Response {
    const injected = state.nextError.get(`${method} ${path.split('/').slice(0, 2).join('/')}`);
    if (injected) {
      state.nextError.delete(`${method} ${path.split('/').slice(0, 2).join('/')}`);
      return json(injected.body, injected.status);
    }
    if (method === 'POST' && path === '/unlock') {
      if (state.failures >= 5) return fail(429, 'Nhập sai PIN quá nhiều lần', { retryAfterSeconds: 900 });
      if (body.pin !== opts.pin) {
        state.failures++;
        if (state.failures >= 5) return fail(429, 'Nhập sai PIN quá nhiều lần', { retryAfterSeconds: 900 });
        return fail(401, 'PIN không đúng', { pinRequired: true });
      }
      state.pinOk = true;
      return json(undefined, 204);
    }
    if (!state.pinOk) return fail(401, 'Album cần PIN để mở', { pinRequired: true });
    if (method === 'GET' && path === '') return json(view());

    if (method === 'POST' && path === '/email-subscription') {
      if (!state.me) return fail(401, 'Cần nhập tên trước', { needsName: true });
      return json(undefined, 202);
    }

    if (method === 'POST' && path === '/choosers') {
      const name = typeof body.displayName === 'string' ? body.displayName : undefined;
      if (state.me) {
        const me = state.choosers.find((c) => c.id === state.me);
        if (me && name !== undefined) me.displayName = name;
        return json(me);
      }
      const chooser = { id: `ch-${state.choosers.length + 1}`, displayName: name ?? `Khách ${state.choosers.length + 1}` };
      state.choosers.push(chooser);
      state.me = chooser.id;
      return json(chooser, 201);
    }
    if (method === 'PATCH' && path === '/choosers/me') {
      const me = state.choosers.find((c) => c.id === state.me);
      if (!me) return fail(401, 'Cần nhập tên trước', { needsName: true });
      me.displayName = String(body.displayName);
      return json(me);
    }

    const pick = /^\/picks\/(.+)$/.exec(path);
    if (pick) {
      if (!state.me) return fail(401, 'Cần nhập tên trước', { needsName: true });
      if (state.closedReason) return fail(423, 'Album đã khoá');
      const set = state.picks.get(pick[1] ?? '');
      if (!set) return fail(404, 'Không tìm thấy ảnh');
      if (method === 'PUT') {
        set.add(state.me);
      } else set.delete(state.me);
      return json(undefined, 204);
    }

    const printPick = /^\/photos\/([^/]+)\/print-pick$/.exec(path);
    if (method === 'PUT' && printPick) {
      if (!state.me) return fail(401, 'Cần nhập tên trước', { needsName: true });
      if (state.closedReason) return fail(423, 'Album đã khoá');
      const id = printPick[1] ?? '';
      if (!state.picks.has(id)) return fail(404, 'Không tìm thấy ảnh');
      const { kind, selected } = body as PrintMark;
      const key = kind === 'gate' ? 'gatePhotoIds' : 'tablePhotoIds';
      const limit = (kind === 'gate' ? opts.gatePhotoCount : opts.tablePhotoCount) ?? 0;
      const ids = state.printSelection[key];
      if (selected && !ids.includes(id)) {
        if (ids.length >= limit) return fail(422, 'Đã chọn đủ số ảnh in');
        state.printSelection[key] = [...ids, id];
      } else if (!selected) state.printSelection[key] = ids.filter((photoId) => photoId !== id);
      return json(undefined, 204);
    }

    if (method === 'POST' && path === '/submit') {
      if (!state.me) return fail(401, 'Cần nhập tên trước', { needsName: true });
      if (pickedCount() === 0 && !state.printSelection.gatePhotoIds.length && !state.printSelection.tablePhotoIds.length) return fail(422, 'Chưa chọn ảnh nào');
      if (opts.quota != null && pickedCount() > opts.quota) return fail(422, `Vượt gói ${opts.quota} ảnh`);
      if (body.printSelection && state.closedReason !== 'submitted') state.printSelection = body.printSelection as PrintSelection;
      state.closedReason = 'submitted';
      return json({ submittedAt: '2026-12-03T10:00:00.000Z', pickedCount: pickedCount() });
    }

    const comments = /^\/photos\/(.+)\/comments$/.exec(path);
    if (comments) {
      const pid = comments[1] ?? '';
      if (method === 'GET') {
        return json(state.comments.filter((c) => c.photoId === pid).map(({ chooserId, ...c }) => ({ ...c, mine: chooserId === state.me })));
      }
      if (!state.me) return fail(401, 'Cần nhập tên trước', { needsName: true });
      const me = state.choosers.find((c) => c.id === state.me);
      const dto: Comment = {
        id: `cm-${state.comments.length + 1}`,
        photoId: pid,
        author: { kind: 'chooser', id: state.me, name: me?.displayName ?? '' },
        body: typeof body.body === 'string' ? body.body : null,
        tags: (body.tags as string[] | undefined) ?? [],
        drawing: (body.drawing as Comment['drawing'] | undefined) ?? null,
        createdAt: '2026-12-03T03:00:00.000Z',
        mine: true,
      };
      state.comments.push({ ...dto, chooserId: state.me });
      return json(dto, 201);
    }
    const del = /^\/comments\/(.+)$/.exec(path);
    if (del && method === 'DELETE') {
      state.comments = state.comments.filter((c) => c.id !== del[1]);
      return json(undefined, 204);
    }
    return fail(404, `Fake API chưa hỗ trợ ${method} ${path}`);
  }

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(raw, 'http://localhost');
    const prefix = `/api/public/a/${TOKEN}`;
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    if (!url.pathname.startsWith(prefix)) return fail(404, 'Không tìm thấy album');
    const path = url.pathname.slice(prefix.length);
    calls.push({ method, path, body });
    const holdKey = `${method} ${path.split('/').slice(0, 2).join('/')}`;
    const hold = holds.get(holdKey);
    if (hold) {
      holds.delete(holdKey);
      await hold;
    }
    await Promise.resolve();
    return handle(method, path, body);
  });

  return {
    state,
    calls,
    fetchMock,
    /** Lần `method` + đầu path (vd 'PUT /picks') tiếp theo trả lỗi này. */
    failNext(key: string, status: number, message: string) {
      state.nextError.set(key, { status, body: { statusCode: status, message } });
    },
    /** Giữ lần gọi `method` + đầu path tiếp theo tới khi gọi hàm trả về (mô phỏng mạng chậm). */
    holdNext(key: string): () => void {
      let release = () => undefined as void;
      holds.set(key, new Promise<void>((r) => (release = r)));
      return () => release();
    },
    callsTo: (method: string, pathPrefix: string) =>
      calls.filter((c) => c.method === method && c.path.startsWith(pathPrefix)),
  };
}
