// Class dùng chung cho nút, để các màn hình đồng nhất mà không cần thư viện UI.
export const btn = {
  primary:
    'inline-flex items-center justify-center gap-2 rounded-button bg-primary px-5 py-2.5 text-sm font-semibold text-on-primary shadow-sm transition hover:bg-primary-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-400 disabled:shadow-none',
  accent:
    'inline-flex items-center justify-center gap-2 rounded-button bg-rose-500 px-5 py-2.5 text-sm font-semibold text-white shadow-sm shadow-rose-500/30 transition hover:bg-rose-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-400 disabled:shadow-none',
  secondary:
    'inline-flex items-center justify-center gap-2 rounded-button bg-neutral-100 px-5 py-2.5 text-sm font-medium text-neutral-800 transition hover:bg-neutral-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
  ghost:
    'inline-flex items-center justify-center gap-1.5 rounded-button px-3 py-2 text-sm font-medium text-neutral-700 transition hover:bg-neutral-100 disabled:opacity-40',
  danger:
    'inline-flex items-center justify-center gap-2 rounded-button bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50',
};

export const input =
  'w-full rounded-field border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-base text-neutral-900 outline-none transition placeholder:text-neutral-400 focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10';

/** Chip lọc dạng pill, dùng ở trang khách và studio. */
export const chip = (active: boolean) =>
  `inline-flex shrink-0 items-center gap-1.5 rounded-button px-3.5 py-1.5 text-sm font-medium transition ${
    active ? 'bg-primary text-on-primary' : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
  }`;
