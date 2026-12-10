import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { meKey, settingsKey, studioApi } from '../api/studio';
import { ApiError } from '../api/http';
import { FullScreenMessage } from '../NotFoundPage';
import { btn } from '../ui/button';
import { useBrandColor } from '../ui/brand';
import { PRODUCT_NAME } from '../ui/product-brand';
import { StudioNotifications } from './StudioNotifications';

const notificationButtonClass = 'grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-neutral-100 text-neutral-700 transition hover:bg-neutral-200';

export function StudioLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useQuery({ queryKey: meKey, queryFn: ({ signal }) => studioApi.me(signal) });
  // Màu và logo chỉ để trang trí: chưa tải xong hay lỗi thì vẫn dùng giao diện mặc định.
  const settings = useQuery({
    queryKey: settingsKey,
    queryFn: ({ signal }) => studioApi.settings(signal),
    enabled: me.isSuccess,
  });
  useBrandColor(settings.data?.primaryColor);
  const logout = useMutation({
    mutationFn: studioApi.logout,
    onSuccess: () => {
      // Xoá sạch cache để tài khoản khác đăng nhập trên cùng máy không thấy dữ liệu cũ.
      qc.clear();
      void navigate('/studio/login', { replace: true });
    },
  });

  if (me.error instanceof ApiError && me.error.status === 401) {
    return <Navigate to="/studio/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (me.isPending) return <FullScreenMessage title="Đang tải…" />;
  if (me.isError) {
    return (
      <FullScreenMessage
        title="Không kết nối được máy chủ"
        action={
          <button type="button" className={btn.secondary} onClick={() => void me.refetch()}>
            Thử lại
          </button>
        }
      />
    );
  }

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-button px-3.5 py-1.5 text-sm font-medium transition ${isActive ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500 hover:text-neutral-900'}`;
  return (
    <div className="min-h-dvh bg-neutral-50">
      <header className="sticky top-0 z-30 border-b border-neutral-200/70 bg-white/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-4 py-2.5 sm:gap-3">
          <span className="flex min-w-0 items-center gap-2">
            {settings.data?.logoUrl ? (
              <img src={settings.data.logoUrl} alt="" className="h-8 w-8 shrink-0 rounded-full bg-white object-contain ring-1 ring-neutral-900/10" />
            ) : (
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-on-primary" aria-hidden="true">
                {me.data.studio.name.trim().charAt(0).toUpperCase()}
              </span>
            )}
            <span className="flex min-w-0 flex-col">
              <span className="text-xs text-neutral-500">{PRODUCT_NAME}</span>
              <span className="truncate font-semibold tracking-tight text-neutral-900">{me.data.studio.name}</span>
            </span>
          </span>
          <nav className="order-last flex gap-0.5 rounded-panel bg-neutral-100 p-1 sm:order-none">
            <NavLink to="/studio" end className={navClass}>
              Album
            </NavLink>
            <NavLink to="/studio/settings" className={navClass}>
              Cài đặt
            </NavLink>
            {me.data.role === 'OWNER' && (
              <NavLink to="/studio/billing" className={navClass}>
                Gói &amp; thanh toán
              </NavLink>
            )}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <StudioNotifications buttonClassName={notificationButtonClass} />
            <button type="button" className={btn.ghost} onClick={() => logout.mutate()} disabled={logout.isPending}>
              Đăng xuất
            </button>
          </div>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
