// Class dùng chung cho nút, để các màn hình đồng nhất mà không cần thư viện UI.
export const btn = {
  primary:
    'inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-not-allowed disabled:bg-neutral-300',
  secondary:
    'inline-flex items-center justify-center gap-2 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-sm font-medium text-neutral-800 hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50',
  ghost:
    'inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50',
};

export const input =
  'w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-base outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-200';
