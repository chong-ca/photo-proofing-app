const TONES = [
  'bg-rose-100 text-rose-700',
  'bg-amber-100 text-amber-800',
  'bg-emerald-100 text-emerald-700',
  'bg-sky-100 text-sky-700',
  'bg-violet-100 text-violet-700',
  'bg-pink-100 text-pink-700',
  'bg-teal-100 text-teal-700',
];

/** Cùng một tên luôn ra cùng một màu, để cả nhà nhận ra nhau qua các ảnh. */
export function avatarTone(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  return TONES[h % TONES.length] ?? TONES[0] ?? '';
}

export function initial(name: string): string {
  return [...name.trim()][0]?.toUpperCase() ?? '?';
}

export function Avatar({ name, dark = false, size = 32 }: { name: string; dark?: boolean; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${dark ? 'bg-neutral-900 text-surface' : avatarTone(name)}`}
      style={{ width: size, height: size, fontSize: size * 0.42 }}
    >
      {initial(name)}
    </span>
  );
}
