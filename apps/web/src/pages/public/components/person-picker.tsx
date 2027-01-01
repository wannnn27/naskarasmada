import { Search, UserCheck, UserPlus, X } from 'lucide-react';
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { FieldError, Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/misc';
import { request } from '@/lib/api';
import type { PersonSearchResult } from '@/lib/types';
import { cn } from '@/lib/utils';

export function PersonPicker({
  mode,
  kategori,
  maxPeople,
  selected,
  onChange,
  error,
}: {
  mode: 'SINGLE' | 'MULTIPLE';
  kategori: 'guru' | 'murid';
  maxPeople: number | null;
  selected: PersonSearchResult[];
  onChange: (people: PersonSearchResult[]) => void;
  error?: string;
}) {
  const [query, setQuery] = React.useState('');
  const [debounced, setDebounced] = React.useState('');

  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 320);
    return () => window.clearTimeout(timer);
  }, [query]);

  const search = useQuery({
    queryKey: ['person-search', kategori, debounced],
    queryFn: async ({ signal }) =>
      import.meta.env.MODE === 'preview'
        ? (await import('../portfolio')).demoPeople(kategori, debounced)
        : request<{ items: PersonSearchResult[] }>(
            `/public/search?q=${encodeURIComponent(debounced)}&kategori=${kategori}&limit=15`,
            { signal },
          ),
    enabled: debounced.length >= 2,
    staleTime: 30_000,
  });

  const pending = query.trim() !== debounced;
  const results = (pending ? [] : (search.data?.items ?? [])).filter(
    (person) => !selected.some((item) => item.identifier === person.identifier),
  );

  const addPerson = (person: PersonSearchResult) => {
    if (mode === 'SINGLE') {
      onChange([person]);
      setQuery('');
      return;
    }
    if (selected.some((item) => item.identifier === person.identifier)) return;
    if (maxPeople && selected.length >= maxPeople) {
      toast.error(`Maksimal ${maxPeople} personel dalam satu surat.`);
      return;
    }
    onChange([...selected, person]);
  };

  const removePerson = (identifier: string) => {
    onChange(selected.filter((person) => person.identifier !== identifier));
  };

  return (
    <div className="space-y-4">
      {selected.length > 0 ? (
        <div className="rounded-xl border border-emerald-border bg-emerald-soft p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[12.5px] font-bold text-emerald">
              <UserCheck className="h-4 w-4" /> Personel terpilih
            </p>
            {mode === 'MULTIPLE' ? (
              <Badge variant="success">
                {selected.length}
                {maxPeople ? ` / ${maxPeople}` : ''} personel
              </Badge>
            ) : null}
          </div>
          <ul className="space-y-2">
            {selected.map((person) => (
              <li
                key={person.identifier}
                className="flex items-center justify-between gap-3 rounded-lg border border-emerald-border bg-white px-3 py-2"
              >
                <span className="min-w-0">
                  <strong className="block truncate text-[13px] text-ink">{person.name}</strong>
                  <span className="block truncate text-xs text-ink-muted">
                    {person.identifier} · {person.detail}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => removePerson(person.identifier)}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-crimson-soft hover:text-crimson"
                  aria-label={`Hapus ${person.name}`}
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Ketik minimal 2 huruf nama, ${kategori === 'guru' ? 'NIP' : 'NIS'}...`}
            className="pl-9"
            maxLength={100}
            autoComplete="off"
            aria-label="Cari personel"
          />
        </div>
        <p className="mt-1.5 text-xs text-ink-muted" role="status" aria-live="polite">
          {pending
            ? 'Menunggu kata kunci…'
            : search.isError
              ? 'Pencarian tidak tersedia.'
              : debounced.length < 2
                ? import.meta.env.MODE === 'preview'
                  ? kategori === 'guru'
                    ? 'Coba cari Bima, Rani, atau Dewi.'
                    : 'Coba cari Alya, Raka, atau Dimas.'
                  : 'Ketik minimal 2 karakter, lalu pilih data resmi dari master sekolah.'
                : search.isFetching
                  ? 'Mencari data personel...'
                  : results.length === 0
                    ? 'Tidak ada personel aktif yang cocok.'
                    : `${results.length} hasil ditemukan. Klik untuk memilih.`}
        </p>
      </div>

      {search.isFetching ? (
        <div className="flex items-center gap-2 rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink-muted">
          <Spinner /> Memuat hasil pencarian...
        </div>
      ) : null}

      {search.isError ? (
        <p
          role="alert"
          className="rounded-lg border border-crimson-border bg-crimson-soft px-3 py-2 text-[13px] text-crimson"
        >
          Pencarian gagal dimuat.{' '}
          <button type="button" className="underline" onClick={() => void search.refetch()}>
            Coba lagi
          </button>
        </p>
      ) : null}

      {debounced.length >= 2 && !search.isFetching && results.length > 0 ? (
        <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-xl border border-line bg-card">
          {results.map((person) => (
            <li key={person.identifier}>
              <button
                type="button"
                onClick={() => addPerson(person)}
                className={cn(
                  'flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left transition-colors hover:bg-brand-soft/60',
                )}
              >
                <span className="min-w-0">
                  <strong className="block truncate text-[13px] text-ink">{person.name}</strong>
                  <span className="block truncate text-xs text-ink-muted">
                    {person.identifier} · {person.detail}
                  </span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-brand-border bg-white px-2 py-1 text-[11px] font-bold text-brand">
                  <UserPlus className="h-3.5 w-3.5" /> Pilih
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <FieldError>{error}</FieldError>

      {mode === 'MULTIPLE' ? (
        <p className="rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink-muted">
          Template ini mendukung banyak personel
          {maxPeople ? ` (maksimal ${maxPeople})` : ' tanpa batas jumlah'}. Pastikan urutan penerima
          sesuai kebutuhan surat.
        </p>
      ) : (
        <p className="rounded-lg border border-line bg-subtle px-3 py-2 text-xs text-ink-muted">
          Pilih satu personel yang akan dicantumkan pada surat.
        </p>
      )}
    </div>
  );
}
