import { ArrowRight, CheckCircle2, Search } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { TemplateIcon } from './template-icon';
import type { Category, LetterTemplate } from '@/lib/types';
import { categoryLabel } from '@/lib/format';
import { cn } from '@/lib/utils';

const CATEGORIES: Array<{ key: Category; label: string }> = [
  { key: 'GURU', label: 'Guru & Staff' },
  { key: 'MURID', label: 'Siswa / Murid' },
  { key: 'UMUM', label: 'Umum / Eksternal' },
];

export function TemplateGallery({
  templates,
  selectedKey,
  category,
  onCategoryChange,
  onSelect,
}: {
  templates: LetterTemplate[];
  selectedKey: string | null;
  category: Category;
  onCategoryChange: (category: Category) => void;
  onSelect: (template: LetterTemplate) => void;
}) {
  const [filter, setFilter] = React.useState('');
  const term = filter.trim().toLowerCase();

  const byCategory = templates.filter((template) => template.category === category);
  const visible = byCategory.filter(
    (template) =>
      !term ||
      template.label.toLowerCase().includes(term) ||
      template.description.toLowerCase().includes(term),
  );

  return (
    <div>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1 rounded-xl bg-muted p-1" role="tablist" aria-label="Kategori personel">
          {CATEGORIES.map((item) => {
            const count = templates.filter((template) => template.category === item.key).length;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={category === item.key}
                onClick={() => onCategoryChange(item.key)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-semibold transition-colors',
                  category === item.key
                    ? 'bg-white text-brand shadow-card'
                    : 'text-ink-secondary hover:text-ink',
                )}
              >
                {item.label}
                <span className="rounded-full bg-brand-soft px-1.5 text-[10.5px] font-bold text-brand">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <Input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Cari jenis surat..."
            className="pl-9"
            maxLength={80}
            aria-label="Cari jenis surat"
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="mt-5 rounded-lg border border-brand-border bg-brand-soft px-4 py-3 text-[13px] text-brand">
          Tidak ada jenis surat yang cocok pada kategori ini.
        </p>
      ) : (
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3" role="tabpanel">
          {visible.map((template) => {
            const selected = template.key === selectedKey;
            return (
              <button
                key={template.key}
                type="button"
                onClick={() => onSelect(template)}
                aria-pressed={selected}
                className={cn(
                  'group flex h-full flex-col rounded-xl border bg-card p-4 text-left transition-all',
                  selected
                    ? 'border-brand shadow-[0_0_0_2px_rgba(29,78,216,0.14)]'
                    : 'border-line shadow-card hover:-translate-y-0.5 hover:border-brand-border hover:shadow-float',
                )}
              >
                <span className="flex items-start justify-between gap-2">
                  <span
                    className={cn(
                      'inline-flex h-10 w-10 items-center justify-center rounded-xl',
                      selected ? 'bg-brand text-white' : 'bg-brand-soft text-brand',
                    )}
                  >
                    <TemplateIcon name={template.icon} className="h-5 w-5" />
                  </span>
                  <span className="flex items-center gap-1.5">
                    <Badge variant={template.isBuiltin ? 'neutral' : 'violet'}>
                      {template.isBuiltin ? categoryLabel(template.category) : 'Template Admin'}
                    </Badge>
                    {selected ? <CheckCircle2 className="h-4 w-4 text-brand" aria-label="Terpilih" /> : null}
                  </span>
                </span>

                <span className="mt-3 block text-sm font-bold text-ink">{template.label}</span>
                <span className="mt-1 block flex-1 text-[12.5px] leading-relaxed text-ink-muted">
                  {template.description}
                </span>

                <span
                  className={cn(
                    'mt-3 inline-flex items-center gap-1 text-[12px] font-bold',
                    selected ? 'text-brand' : 'text-ink-secondary group-hover:text-brand',
                  )}
                >
                  {selected ? 'Template terpilih' : 'Pilih Template'} <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
