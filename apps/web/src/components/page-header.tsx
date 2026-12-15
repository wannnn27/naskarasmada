import * as React from 'react';

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-brand">{eyebrow}</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-ink sm:text-[28px]">{title}</h1>
        {description ? <p className="mt-1 max-w-3xl text-sm text-ink-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'brand',
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  icon?: React.ReactNode;
  tone?: 'brand' | 'success' | 'warning' | 'danger' | 'violet';
}) {
  const tones: Record<string, string> = {
    brand: 'bg-brand-soft text-brand',
    success: 'bg-emerald-soft text-emerald',
    warning: 'bg-amber-soft text-amber',
    danger: 'bg-crimson-soft text-crimson',
    violet: 'bg-violet-soft text-violet',
  };
  return (
    <article className="rounded-xl border border-line bg-card p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wide text-ink-muted">{label}</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums tracking-tight text-ink">{value}</p>
          {hint ? <p className="mt-1 text-xs text-ink-muted">{hint}</p> : null}
        </div>
        {icon ? (
          <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tones[tone]}`}>
            {icon}
          </span>
        ) : null}
      </div>
    </article>
  );
}
