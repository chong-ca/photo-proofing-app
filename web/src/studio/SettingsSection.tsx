import type { ReactNode } from 'react';

export function SettingsSection({ id, title, description, icon, children }: {
  id: string;
  title: string;
  description: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} tabIndex={-1} aria-labelledby={`${id}-heading`} className="min-w-0 scroll-mt-24 overflow-hidden rounded-2xl border border-neutral-200/80 bg-surface shadow-sm sm:scroll-mt-20">
      <header data-studio-guide={id} className="flex items-start gap-3 border-b border-neutral-100 px-4 py-4 sm:px-6 sm:py-5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-neutral-800">{icon}</span>
        <div className="min-w-0">
          <h2 id={`${id}-heading`} className="text-base font-semibold tracking-tight text-neutral-950 sm:text-lg">{title}</h2>
          <p className="mt-0.5 text-sm leading-relaxed text-neutral-600">{description}</p>
        </div>
      </header>
      <div className="p-4 sm:p-6">{children}</div>
    </section>
  );
}
