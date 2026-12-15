import { cn } from '@/lib/utils';

export function BrandLogo({
  className,
  imageClassName,
}: {
  className?: string;
  imageClassName?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/70 bg-white p-1 shadow-card',
        className,
      )}
    >
      <img
        src="/smada.png"
        alt="Logo SMAN 2 Wonosari"
        className={cn('h-full w-full object-contain', imageClassName)}
      />
    </span>
  );
}
