import { ALBUM_PACKAGE_PALETTE, type AlbumPackageColor, type AlbumSummary } from '@trap-anh/shared';

export function AlbumPackageBadge({ color, label }: { color: AlbumPackageColor; label: string }) {
  const accent = ALBUM_PACKAGE_PALETTE.find((option) => option.color === color)?.accent ?? '#71717a';
  return (
    <span
      className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-black/10 px-2.5 py-0.5 align-middle text-xs font-semibold text-[#27272a]"
      style={{ backgroundColor: color }}
      title={label}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
      <span className="truncate">{label}</span>
    </span>
  );
}

export function AssignedAlbumPackageBadge({ albumPackage }: { albumPackage: NonNullable<AlbumSummary['albumPackage']> }) {
  const { color, name, customized } = albumPackage;
  return <AlbumPackageBadge color={color} label={customized ? `${name} · Tuỳ chỉnh` : name} />;
}
