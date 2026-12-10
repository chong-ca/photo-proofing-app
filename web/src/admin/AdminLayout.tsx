import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigate, NavLink, Outlet, useNavigate } from 'react-router';
import { adminApi, adminMeKey } from '../api/admin';
import { ApiError } from '../api/http';
import { FullScreenMessage } from '../NotFoundPage';
import { btn } from '../ui/button';
import { PRODUCT_MARK_URL, PRODUCT_NAME } from '../ui/product-brand';

export function AdminLayout() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const me = useQuery({ queryKey: adminMeKey, queryFn: ({ signal }) => adminApi.me(signal) });
  const logout = useMutation({
    mutationFn: adminApi.logout,
    onSuccess: () => {
      // Xoá sạch cache để người dùng sau trên cùng máy không thấy dữ liệu quản trị.
      qc.clear();
      void navigate('/admin/login', { replace: true });
    },
  });

  if (me.error instanceof ApiError && me.error.status === 401) return <Navigate to="/admin/login" replace />;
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
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-2.5">
          <span className="flex items-center gap-2">
            <img src={PRODUCT_MARK_URL} width={28} height={28} alt="" />
            <span className="font-semibold tracking-tight text-neutral-900">{PRODUCT_NAME}</span>
            <span className="rounded-sm bg-neutral-900 px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-white">Admin</span>
          </span>
          <nav aria-label="Quản trị" className="flex gap-0.5 rounded-panel bg-neutral-100 p-1">
            <NavLink to="/admin" end className={navClass}>
              Tổng quan
            </NavLink>
            <NavLink to="/admin/studios" className={navClass}>
              Studio
            </NavLink>
            <NavLink to="/admin/plans" className={navClass}>
              Gói
            </NavLink>
            <NavLink to="/admin/payments" className={navClass}>
              Thanh toán
            </NavLink>
          </nav>
          <span className="ml-auto hidden truncate text-sm text-neutral-500 md:inline">{me.data.email}</span>
          <button type="button" className={`${btn.ghost} ml-auto md:ml-0`} onClick={() => logout.mutate()} disabled={logout.isPending}>
            Đăng xuất
          </button>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
