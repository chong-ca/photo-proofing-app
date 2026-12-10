import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, matchPath, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { meKey, settingsKey, studioApi } from '../api/studio';
import { ApiError } from '../api/http';
import { FullScreenMessage } from '../NotFoundPage';
import { btn } from '../ui/button';
import { useBrandColor } from '../ui/brand';
import { PRODUCT_NAME } from '../ui/product-brand';
import { LogoutIcon, StaggeredMenuIcon } from '../ui/icons';
import { SideMenu } from '../ui/SideMenu';
import { useResponsiveDialog } from '../ui/useResponsiveDialog';
import { StudioNotifications } from './StudioNotifications';
import { albumListPath } from './status';

const menuButtonClass = 'grid size-11 shrink-0 cursor-pointer place-items-center rounded-button bg-neutral-100 text-neutral-700 transition hover:bg-neutral-200';
const navLinkClass =
  'flex min-h-11 items-center rounded-button px-3.5 text-sm font-medium whitespace-nowrap text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-900 aria-[current]:bg-neutral-100 aria-[current]:text-neutral-900 sm:min-h-8 sm:aria-[current]:bg-white sm:aria-[current]:shadow-sm';

export function StudioLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const menu = useResponsiveDialog('(min-width: 40rem)');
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
      menu.close();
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

  const albumIsCurrentPage = matchPath('/studio', location.pathname);
  const albumIsCurrentSection = matchPath('/studio/albums/*', location.pathname);
  const navLinks = (
    <>
      <Link
        to={albumListPath(location.state)}
        className={navLinkClass}
        aria-current={albumIsCurrentPage ? 'page' : albumIsCurrentSection ? 'location' : undefined}
        onClick={menu.close}
      >
        Album
      </Link>
      <NavLink to="/studio/settings" className={navLinkClass} onClick={menu.close}>
        Cài đặt
      </NavLink>
      {me.data.role === 'OWNER' && (
        <NavLink to="/studio/billing" className={navLinkClass} onClick={menu.close}>
          Gói &amp; thanh toán
        </NavLink>
      )}
    </>
  );
  const logoutButton = (
    <button
      type="button"
      className={`${btn.ghost} min-h-11 cursor-pointer whitespace-nowrap disabled:cursor-default`}
      onClick={() => logout.mutate()}
      disabled={logout.isPending}
    >
      <LogoutIcon width={18} height={18} />
      Đăng xuất
    </button>
  );

  return (
    <div className="min-h-dvh bg-neutral-50">
      <header className="sticky top-0 z-30 border-b border-neutral-200/70 bg-white/80 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-2 sm:gap-3">
          <button
            {...menu.trigger}
            type="button"
            aria-label="Menu Studio"
            className="grid size-11 shrink-0 items-center justify-items-start rounded-button text-neutral-700 transition-colors hover:text-primary sm:hidden"
          >
            <StaggeredMenuIcon />
          </button>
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
          <nav aria-label="Điều hướng Studio" className="hidden shrink-0 gap-0.5 rounded-panel bg-neutral-100 p-1 sm:flex">
            {navLinks}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <StudioNotifications buttonClassName={menuButtonClass} />
            <div className="hidden sm:flex">{logoutButton}</div>
          </div>
        </div>
      </header>
      <SideMenu
        menu={menu}
        title="Menu Studio"
        closeLabel="Đóng menu"
        className="bg-white text-neutral-900"
        closeClassName={menuButtonClass}
      >
        <nav aria-label="Điều hướng Studio" className="grid gap-1 border-t border-neutral-200 pt-3">
          {navLinks}
        </nav>
        <div className="mt-auto border-t border-neutral-200 pt-3">{logoutButton}</div>
      </SideMenu>
      <Outlet />
    </div>
  );
}
