export function NotFoundPage() {
  return <FullScreenMessage title="Không tìm thấy trang" detail="Kiểm tra lại đường link studio gửi cho bạn." />;
}

export function FullScreenMessage({ title, detail, action }: { title: string; detail?: string; action?: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{title}</h1>
      {detail && <p className="text-sm text-neutral-500">{detail}</p>}
      {action}
    </main>
  );
}
