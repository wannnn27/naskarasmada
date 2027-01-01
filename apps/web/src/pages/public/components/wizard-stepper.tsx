import { cloudDemo } from '@/lib/cloud-demo';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export const WIZARD_STEPS = [
  'Jenis Surat',
  'Cari Personel',
  'Isi Detail',
  import.meta.env.MODE === 'preview' && !cloudDemo ? 'Ringkasan & Unduh' : 'Pratinjau & Unduh',
] as const;

export function WizardStepper({
  current,
  manual = false,
  reachable,
  onSelect,
}: {
  current: number;
  manual?: boolean;
  reachable: (step: number) => boolean;
  onSelect: (step: number) => void;
}) {
  return (
    <ol className="flex w-full items-center gap-1 px-2 py-2 sm:gap-2 sm:px-4">
      {WIZARD_STEPS.map((label, index) => {
        const step = index + 1;
        const active = current === step;
        const done = current > step;
        const enabled = reachable(step);
        return (
          <li
            key={label}
            className={cn(
              'flex min-w-0 items-center gap-1 md:flex-1 md:gap-2 md:last:flex-none',
              active ? 'flex-1' : 'shrink-0',
            )}
          >
            <button
              type="button"
              onClick={() => enabled && onSelect(step)}
              disabled={!enabled}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-left transition-colors sm:px-2',
                enabled ? 'hover:bg-subtle' : 'cursor-not-allowed',
              )}
            >
              <span
                className={cn(
                  'inline-flex h-7 w-7 lg:h-8 lg:w-8 shrink-0 items-center justify-center rounded-full border text-xs font-bold',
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
                  'text-xs font-semibold sm:text-sm lg:text-base',
                  !active && 'sr-only md:not-sr-only',
                  active ? 'text-brand' : done ? 'text-emerald' : 'text-ink-muted',
                )}
              >
                {manual && step === 2 ? 'Identitas' : label}
              </span>
            </button>
            {index < WIZARD_STEPS.length - 1 ? (
              <span
                className={cn(
                  'hidden h-px flex-1 md:block',
                  done ? 'bg-emerald-border' : 'bg-line',
                )}
                aria-hidden="true"
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
