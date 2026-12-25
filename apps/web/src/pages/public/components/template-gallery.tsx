import { ArrowRight, Building2, CheckCircle2, GraduationCap, Presentation, Search, type LucideIcon } from 'lucide-react';
import * as React from 'react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { TemplateIcon } from './template-icon';
import type { Category, LetterTemplate } from '@/lib/types';
import { cn } from '@/lib/utils';

const CATEGORIES: Array<{ key: Category; label: string; icon: LucideIcon }> = [
  { key: 'GURU', icon: Presentation, label: 'Guru & Staf' },
  { key: 'MURID', icon: GraduationCap, label: 'Siswa / Murid' },
  { key: 'UMUM', icon: Building2, label: 'Umum / Eksternal' },
];

const iconColors: Record<string, string> = {
  microphone: 'text-violet-700',
  award: 'text-violet-700',
  'calendar-minus': 'text-violet-700',
  envelope: 'text-teal-700',
  'user-nurse': 'text-teal-700',
  'user-graduate': 'text-teal-700',
  'envelope-open-text': 'text-teal-700',
  medal: 'text-amber-800',
  'file-signature': 'text-amber-800',
};

export function TemplateGallery({
  templates,
  isStaff,
  selectedKey,
  category,
  onCategoryChange,
  onSelect,
}: {
  templates: LetterTemplate[];
  isStaff: boolean;
  selectedKey: string | null;
  category: Category;
  onCategoryChange: (category: Category) => void;
  onSelect: (template: LetterTemplate) => void;
}) {
  const [filter, setFilter] = React.useState('');
  const changeCategory = (next: Category) => {
    setFilter('');
    onCategoryChange(next);
  };
  const term = filter.trim().toLowerCase();

  const categories = CATEGORIES.filter((item) =>
    templates.some((template) => template.category === item.key),
  );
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
        <div
          className="flex flex-wrap gap-1 xl:gap-3"
          role="tablist"
          aria-label="Kategori personel"
        >
          {categories.map((item, index) => {
            const count = templates.filter((template) => template.category === item.key).length;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                id={'category-' + item.key}
                aria-controls="template-list"
                tabIndex={category === item.key ? 0 : -1}
                onKeyDown={(event) => {
                  const next = {
                    ArrowRight: (index + 1) % categories.length,
                    ArrowLeft: (index + categories.length - 1) % categories.length,
                    Home: 0,
                    End: categories.length - 1,
                  }[event.key];
                  if (next === undefined) return;
                  event.preventDefault();
                  event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
                  changeCategory(categories[next].key);
                }}
                aria-selected={category === item.key}
                onClick={() => changeCategory(item.key)}
                className={cn(
                  'inline-flex items-center gap-2 border-b-[3px] px-2 py-2 text-sm font-semibold transition-colors',
                  category === item.key
                    ? 'border-brand text-brand'
                    : 'border-transparent text-ink-secondary hover:text-ink',
                )}
              >
                <item.icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
                <span className="rounded-md bg-blue-100 px-1.5 text-xs font-bold text-brand-dark">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:max-w-[28%]">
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

      <div id="template-list" role="tabpanel" aria-labelledby={'category-' + category}>
        {!isStaff && category !== 'UMUM' && (
          <p className="mt-4 rounded-lg bg-brand-soft px-4 py-3 text-sm text-brand">
            Untuk mengajukan surat ini, sampaikan jenis surat, tujuan, dan tanggal yang diperlukan kepada Tata Usaha.
          </p>
        )}
        {visible.length === 0 ? (
          <p className="mt-5 rounded-lg border border-brand-border bg-brand-soft px-4 py-3 text-sm text-brand">
            Tidak ada jenis surat yang cocok pada kategori ini.
          </p>
        ) : (
          <div className="mt-4 grid gap-3 lg:grid-cols-3 xl:gap-5">
            {visible.map((template) => {
              const row = cn(
                'letter-option flex w-full items-center gap-3 rounded-xl px-3 py-3 sm:gap-4 sm:px-4 lg:flex-col lg:items-start lg:gap-3 lg:p-5',
                iconColors[template.icon ?? ''] ?? 'text-brand',
              );
              const icon = (
                <>
                  <TemplateIcon name={template.icon} className="letter-watermark hidden" />
                  <span className="letter-symbol grid h-12 w-10 shrink-0 place-items-center rounded-md">
                    <TemplateIcon name={template.icon} className="h-5 w-5 text-white" />
                  </span>
                </>
              );
              if (!isStaff && (template.category !== 'UMUM' || template.personMode !== 'NONE')) {
                return (
                  <article key={template.key} className={row}>
                    {icon}
                    <div className="min-w-0 flex-1 [overflow-wrap:anywhere] lg:w-full">
                      <h3 className="font-bold text-ink lg:text-lg">{template.label}</h3>
                      <p className="mt-1 text-sm text-ink-secondary">{template.description}</p>
                      <p className="mt-2 text-sm font-semibold">Dilayani Tata Usaha</p>
                    </div>
                  </article>
                );
              }
              const selected = template.key === selectedKey;
              return (
                <button
                  key={template.key}
                  type="button"
                  onClick={() => onSelect(template)}
                  aria-pressed={selected}
                  className={cn(row, 'text-left transition-colors')}
                >
                  {icon}
                  <span className="min-w-0 flex-1 [overflow-wrap:anywhere] lg:w-full">
                    <span className="block font-bold text-ink lg:text-lg">
                      {template.label}
                      {!template.isBuiltin && <Badge variant="violet">Template Admin</Badge>}
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-ink-secondary">
                      {template.description}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 text-sm font-semibold lg:mt-auto">
                    <span className="sr-only sm:not-sr-only">
                      {selected ? 'Template terpilih' : 'Pilih Template'}
                    </span>
                    {selected ? <CheckCircle2 size={19} /> : <ArrowRight size={18} />}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
