import { useOutletContext } from 'react-router-dom';
import * as React from 'react';

export function PageHeader({
  eyebrow,
  metadata,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  metadata?: React.ReactNode;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  const context = useOutletContext<{ pageIcon?: React.ReactNode } | null>();
  return (
    <header className="workspace-heading mb-5 flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 flex-1 basis-80 items-start gap-3">
        {context?.pageIcon && (
          <span className="sipena-blue hidden size-12 shrink-0 items-center justify-center rounded-xl text-white sm:flex [&>svg]:size-6" aria-hidden="true">
            {context.pageIcon}
          </span>
        )}
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <p className="text-xs font-semibold text-brand">{eyebrow}</p>
          <h1 className="text-2xl font-bold leading-tight tracking-tight text-ink sm:text-[1.7rem]">
            {title}
          </h1>
          {description && <p className="mt-1 max-w-prose text-sm text-ink-secondary">{description}</p>}
          {metadata && <div className="mt-3 flex flex-wrap items-center gap-2">{metadata}</div>}
        </div>
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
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
    <article className="metric min-w-0 rounded-xl border border-line bg-card p-3 shadow-card sm:p-4">
      <div className="relative flex items-start justify-between gap-1">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink-secondary">{label}</p>
          <p className="mt-1 text-3xl font-bold tabular-nums tracking-tight text-ink">
            {value}
          </p>
          {hint ? <p className="mt-1 text-xs text-ink-muted">{hint}</p> : null}
        </div>
        {icon ? (
          <span
            className={`hidden sm:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${tones[tone]}`}
          >
            {icon}
          </span>
        ) : null}
      </div>
    </article>
  );
}
