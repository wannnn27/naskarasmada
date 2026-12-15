import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide',
  {
    variants: {
      variant: {
        neutral: 'border-line bg-muted text-ink-secondary',
        brand: 'border-brand-border bg-brand-soft text-brand',
        success: 'border-emerald-border bg-emerald-soft text-emerald',
        warning: 'border-amber-border bg-amber-soft text-amber',
        danger: 'border-crimson-border bg-crimson-soft text-crimson',
        violet: 'border-violet-border bg-violet-soft text-violet',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { badgeVariants };
