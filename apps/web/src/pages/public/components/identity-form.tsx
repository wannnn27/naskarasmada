import { cloudDemo } from '@/lib/cloud-demo';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FieldError, Input, Label } from '@/components/ui/input';
import type { LetterTemplate } from '@/lib/types';

type Identity = Record<string, string>;
export function identityError(template: LetterTemplate, rows: Identity[]) {
  const seen = new Set<string>();
  for (const [index, row] of rows.entries()) {
    for (const field of template.identityFields ?? []) {
      const value = row[field.name]?.trim();
      if (field.required && !value)
        return 'Lengkapi ' + field.label + ' untuk orang ke-' + (index + 1) + '.';
      if (value && ['nip', 'nis', 'nisn'].includes(field.name) && !/^\d+$/.test(value))
        return field.label + ' harus berupa angka.';
    }
    const id = (row.nip || row.nis || '').trim();
    if (seen.has(id)) return 'Jangan mencantumkan orang yang sama dua kali.';
    seen.add(id);
  }
  return null;
}

export function IdentityForm({
  template,
  rows,
  onChange,
  error,
  compact = false,
}: {
  template: LetterTemplate;
  rows: Identity[];
  onChange: (rows: Identity[]) => void;
  error?: string;
  compact?: boolean;
}) {
  const fields = template.identityFields ?? [];
  const kind = template.category === 'GURU' ? 'guru atau staf' : 'siswa';
  const multiple = template.personMode === 'MULTIPLE';
  const renderFields = (i: number, required: boolean) =>
    fields
      .filter((f) => f.required === required)
      .map((f) => {
        const id = 'identity-' + i + '-' + f.name;
        return (
          <div key={id}>
            <Label htmlFor={id} required={f.required}>
              {f.label}
            </Label>
            <Input
              id={id}
              autoComplete="off"
              maxLength={f.maxLength}
              inputMode={['nip', 'nis', 'nisn'].includes(f.name) ? 'numeric' : 'text'}
              value={rows[i][f.name] ?? ''}
              onChange={(e) =>
                onChange(rows.map((r, j) => (j === i ? { ...r, [f.name]: e.target.value } : r)))
              }
            />
          </div>
        );
      });
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-secondary">
        {cloudDemo
          ? 'Gunakan identitas fiktif. Kamu bisa mengubah contoh di bawah ini.'
          : 'Isi identitas sesuai dokumen yang kamu miliki. Data ini hanya digunakan untuk surat dan arsip TU.'}
      </p>
      {rows.map((_, i) => (
        <fieldset key={i} className="space-y-3 rounded-xl border border-line p-4">
          <legend className="px-1 text-sm font-bold text-brand-dark">
            Identitas {kind} {multiple ? i + 1 : ''}
          </legend>
          <div className={compact ? 'grid gap-3' : 'grid gap-3 sm:grid-cols-2'}>
            {renderFields(i, true)}
          </div>
          {fields.some((f) => !f.required) && (
            <details>
              <summary className="cursor-pointer text-sm font-semibold text-brand">
                Data tambahan jika diperlukan
              </summary>
              <div className={compact ? 'mt-3 grid gap-3' : 'mt-3 grid gap-3 sm:grid-cols-2'}>
                {renderFields(i, false)}
              </div>
            </details>
          )}
          {rows.length > 1 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onChange(rows.filter((_, j) => j !== i))}
            >
              <Trash2 className="size-4" /> Hapus orang ini
            </Button>
          )}
        </fieldset>
      ))}
      {multiple && rows.length < (template.maxPeople ?? 100) && (
        <Button variant="secondary" onClick={() => onChange([...rows, {}])}>
          <Plus className="size-4" /> Tambah {kind}
        </Button>
      )}
      <FieldError>{error}</FieldError>
    </div>
  );
}
