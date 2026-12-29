import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, matchPath, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { meKey, settingsKey, studioApi } from '../api/studio';
import { ApiError, errorMessage } from '../api/http';
import { FullScreenMessage } from '../NotFoundPage';
import { btn } from '../ui/button';
import { useBrandColor } from '../ui/brand';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { PRODUCT_NAME } from '../ui/product-brand';
import { CardIcon, FolderIcon, HelpIcon, LogoutIcon, SettingsIcon, StaggeredMenuIcon, UndoIcon } from '../ui/icons';
import { SideMenu } from '../ui/SideMenu';
import { ThemeToggle } from '../ui/Theme';
import { useToast } from '../ui/toast';
import { useResponsiveDialog } from '../ui/useResponsiveDialog';
import { StudioNotifications } from './StudioNotifications';
import { uiGuidesEnabled } from '../ui/feature-flags';
import { StudioGuide } from './StudioGuide';
import { albumListPath } from './status';

const menuButtonClass = 'grid size-11 shrink-0 cursor-pointer place-items-center rounded-button bg-neutral-100 text-neutral-700 transition hover:bg-neutral-200';
const navLinkClass =
  'flex min-h-11 items-center gap-2 rounded-button px-3.5 text-sm font-medium whitespace-nowrap text-neutral-600 transition hover:bg-neutral-100 hover:text-neutral-900 aria-[current]:bg-neutral-100 aria-[current]:text-neutral-900 sm:min-h-8 sm:aria-[current]:bg-surface sm:aria-[current]:shadow-sm';

export function StudioLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const menu = useResponsiveDialog('(min-width: 40rem)');
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [guideLocation, setGuideLocation] = useState<string | null>(null);
  const studioRoot = useRef<HTMLDivElement>(null);
  const guideTrigger = useRef<HTMLButtonElement>(null);
  const guidesEnabled = uiGuidesEnabled();
  const guideOpen = guidesEnabled && guideLocation === location.key;
  if (guideLocation !== null && !guideOpen) setGuideLocation(null);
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
      setConfirmLogout(false);
      // Xoá sạch cache để tài khoản khác đăng nhập trên cùng máy không thấy dữ liệu cũ.
      qc.clear();
      void navigate('/studio/login', { replace: true });
    },
    onError: (error) => toast(errorMessage(error), 'error'),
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
            <UndoIcon width={16} height={16} /> Thử lại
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
        <FolderIcon width={16} height={16} /> Album
      </Link>
      <NavLink to="/studio/settings" className={navLinkClass} onClick={menu.close}>
        <SettingsIcon width={16} height={16} /> Cài đặt
      </NavLink>
      {me.data.role === 'OWNER' && (
        <NavLink to="/studio/billing" className={navLinkClass} onClick={menu.close}>
          <CardIcon width={16} height={16} /> Gói &amp; thanh toán
        </NavLink>
      )}
    </>
  );
  return (
    <>
    <div ref={studioRoot} inert={guideOpen} className="min-h-dvh bg-neutral-50">
      <header className="sticky top-0 z-30 border-b border-neutral-200/70 bg-surface/80 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-2 sm:gap-3">
          <button
            {...menu.trigger}
            type="button"
            aria-label="Menu Studio"
            className="grid size-11 shrink-0 items-center justify-items-start rounded-button text-neutral-700 transition-colors hover:text-primary sm:hidden"
          >
            <StaggeredMenuIcon />
          </button>
          <Link to="/studio" aria-label="Logo Studio, mở trang Album" className="flex min-w-0 items-center gap-2 rounded-button hover:opacity-80">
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
          </Link>
          <nav aria-label="Điều hướng Studio" className="hidden shrink-0 gap-0.5 rounded-panel bg-neutral-100 p-1 sm:flex">
            {navLinks}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2">
            {guidesEnabled && <button
              ref={guideTrigger}
              type="button"
              aria-label="Hướng dẫn Studio"
              aria-haspopup="dialog"
              title="Hướng dẫn Studio"
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-button px-2.5 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-primary"
              onClick={() => setGuideLocation(location.key)}
            >
              <HelpIcon width={20} height={20} /> <span className="hidden lg:inline">Hướng dẫn</span>
            </button>}
            <ThemeToggle />
            <StudioNotifications readOnly={me.data.demo} />
            <button
              type="button"
              aria-label="Đăng xuất"
              aria-haspopup="dialog"
              title="Đăng xuất"
              className="hidden size-11 shrink-0 cursor-pointer place-items-center rounded-button text-neutral-700 transition-colors hover:text-primary sm:grid"
              onClick={() => setConfirmLogout(true)}
            >
              <LogoutIcon width={22} height={22} />
            </button>
          </div>
        </div>
      </header>
      {me.data.demo && (
        <p role="note" className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">
          Bạn đang xem thử studio demo. Mọi thay đổi sẽ không được lưu.
        </p>
      )}
      <SideMenu
        menu={menu}
        title="Menu Studio"
        closeLabel="Đóng menu"
        className="bg-surface text-neutral-900"
        closeClassName={menuButtonClass}
      >
        <nav aria-label="Điều hướng Studio" className="grid gap-1 border-t border-neutral-200 pt-3">
          {navLinks}
        </nav>
        <div className="mt-auto border-t border-neutral-200 pt-3">
          <button
            type="button"
            aria-haspopup="dialog"
            className={`${btn.ghost} min-h-11 cursor-pointer whitespace-nowrap`}
            onClick={() => {
              menu.close();
              setConfirmLogout(true);
            }}
          >
            <LogoutIcon width={18} height={18} /> Đăng xuất
          </button>
        </div>
      </SideMenu>
      <Outlet />
      <ConfirmDialog
        open={confirmLogout}
        title="Đăng xuất khỏi Studio?"
        confirmLabel="Đăng xuất"
        confirmIcon={<LogoutIcon width={16} height={16} />}
        busy={logout.isPending}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => logout.mutate()}
      />
    </div>
    {guideOpen && <StudioGuide root={studioRoot} onClose={() => {
      setGuideLocation(null);
      requestAnimationFrame(() => guideTrigger.current?.focus({ preventScroll: true }));
    }} />}
    </>
  );
}
