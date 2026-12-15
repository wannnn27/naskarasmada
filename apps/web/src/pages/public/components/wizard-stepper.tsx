import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export const WIZARD_STEPS = ['Jenis Surat', 'Cari Personel', 'Isi Detail', 'Ringkasan & Unduh'] as const;

export function WizardStepper({
  current,
  reachable,
  onSelect,
}: {
  current: number;
  reachable: (step: number) => boolean;
  onSelect: (step: number) => void;
}) {
  return (
    <ol className="flex w-full items-center gap-1 overflow-x-auto rounded-xl border border-line bg-card px-3 py-2.5 shadow-card sm:gap-2 sm:px-4">
      {WIZARD_STEPS.map((label, index) => {
        const step = index + 1;
        const active = current === step;
        const done = current > step;
        const enabled = reachable(step);
        return (
          <li key={label} className="flex min-w-0 flex-1 items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => enabled && onSelect(step)}
              disabled={!enabled}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors sm:px-2',
                enabled ? 'hover:bg-subtle' : 'cursor-not-allowed',
              )}
            >
              <span
                className={cn(
                  'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold',
                  active
                    ? 'border-brand bg-brand text-white'
                    : done
                      ? 'border-emerald-border bg-emerald-soft text-emerald'
                      : 'border-line bg-subtle text-ink-muted',
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : step}
              </span>
              <span
                className={cn(
                  'truncate text-[11.5px] font-semibold sm:text-[12.5px]',
                  active ? 'text-brand' : done ? 'text-emerald' : 'text-ink-muted',
                )}
              >
                {label}
              </span>
            </button>
            {index < WIZARD_STEPS.length - 1 ? (
              <span
                className={cn('hidden h-px w-4 shrink-0 sm:block', done ? 'bg-emerald-border' : 'bg-line')}
                aria-hidden="true"
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
