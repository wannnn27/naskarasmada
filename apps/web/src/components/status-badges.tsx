import { AlertCircle, Loader2, RotateCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Category, LetterStatus, Role } from '@/lib/types';
import { categoryLabel, roleLabel, statusLabel } from '@/lib/format';

export function StatusBadge({ status }: { status: LetterStatus }) {
  const variant =
    status === 'GENERATED'
      ? 'success'
      : status === 'FAILED'
        ? 'danger'
        : status === 'CANCELLED'
          ? 'warning'
          : 'brand';
  return <Badge variant={variant}>{statusLabel(status)}</Badge>;
}

export function CategoryBadge({ category }: { category: Category }) {
  const variant = category === 'GURU' ? 'brand' : category === 'MURID' ? 'violet' : 'neutral';
  return <Badge variant={variant}>{categoryLabel(category)}</Badge>;
}

export function RoleBadge({ role }: { role: Role }) {
  return <Badge variant={role === 'ADMIN' ? 'brand' : 'neutral'}>{roleLabel(role)}</Badge>;
}

export function LoadingBlock({ label = 'Memuat data...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-3 rounded-xl border border-line bg-card px-6 py-16 text-sm text-ink-muted">
      <Loader2 className="h-5 w-5 animate-spin text-brand" />
      {label}
    </div>
  );
}

export function ErrorBlock({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-crimson-border bg-crimson-soft px-6 py-12 text-center">
      <AlertCircle className="h-7 w-7 text-crimson" />
      <p className="max-w-lg text-sm font-semibold text-crimson">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RotateCw className="h-4 w-4" /> Coba lagi
        </Button>
      ) : null}
    </div>
  );
}
