import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { adminApi, adminOverviewKey } from '../api/admin';
import { errorMessage } from '../api/http';
import { formatBytes, formatCount } from '../ui/format';

export function OverviewPage() {
  const overview = useQuery({ queryKey: adminOverviewKey, queryFn: ({ signal }) => adminApi.overview(signal) });

  return (
    <main className="mx-auto max-w-7xl px-4 py-8">
      <h1 className="mb-6 text-3xl font-semibold tracking-tight text-neutral-900">Tổng quan</h1>
      {overview.isPending && <p className="text-sm text-neutral-500">Đang tải số liệu…</p>}
      {overview.isError && (
        <p role="alert" className="text-sm text-red-600">
          {errorMessage(overview.error)}
        </p>
      )}
      {overview.data && (
        <>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Stat label="Studio" value={formatCount(overview.data.studioCount)} />
            <Stat label="Studio mới (30 ngày)" value={formatCount(overview.data.newStudioCount)} />
            <Stat label="Studio đang khoá" value={formatCount(overview.data.suspendedStudioCount)} />
            <Stat label="Album" value={formatCount(overview.data.albumCount)} />
            <Stat label="Ảnh" value={formatCount(overview.data.photoCount)} />
            <Stat label="Dung lượng ảnh gốc" value={formatBytes(overview.data.storageBytes)} />
          </dl>
          <div className="mt-6 flex flex-wrap gap-4 text-sm font-medium">
            <Link to="/admin/studios" className="text-neutral-900 underline-offset-4 hover:underline">
              Quản lý studio →
            </Link>
            <Link to="/admin/plans" className="text-neutral-900 underline-offset-4 hover:underline">
              Quản lý gói →
            </Link>
          </div>
        </>
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-panel bg-white p-5 shadow-sm ring-1 ring-neutral-900/5">
      <dt className="text-sm text-neutral-500">{label}</dt>
      <dd className="mt-1 text-3xl font-semibold tracking-tight text-neutral-900">{value}</dd>
    </div>
  );
}
