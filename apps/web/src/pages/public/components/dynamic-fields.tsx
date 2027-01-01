import { cloudDemo } from '@/lib/cloud-demo';
import { FieldError, FieldHint, Input, Label, Select, Textarea } from '@/components/ui/input';
import type { LetterField } from '@/lib/types';
import { cn } from '@/lib/utils';

const ALIASES: Record<string, string[]> = {
  tanggal_surat: ['tanggalSurat'],
  kode_arsip: ['kodeArsip'],
  nomor_surat_custom: ['nomorSuratCustom'],
};

function errorFor(name: string, errors: Record<string, string>): string | undefined {
  return (
    errors[`fields.${name}`] ??
    errors[name] ??
    (ALIASES[name] ?? []).map((alias) => errors[alias]).find(Boolean)
  );
}

function archiveOptions(field: LetterField): Array<{ value: string; label: string }> {
  return (field.options ?? []).map((option) => {
    const separator = option.indexOf(' - ');
    if (separator === -1) return { value: option, label: option };
    return { value: option.slice(0, separator), label: option };
  });
}

export function DynamicFields({
  fields,
  values,
  errors,
  onChange,
  compact = false,
}: {
  compact?: boolean;
  fields: LetterField[];
  values: Record<string, string>;
  errors: Record<string, string>;
  onChange: (name: string, value: string) => void;
}) {
  if (fields.length === 0) {
    return <p className="text-sm text-ink-muted">Template ini tidak memerlukan isian tambahan.</p>;
  }

  return (
    <div className={cn('grid gap-4', !compact && 'sm:grid-cols-2')}>
      {fields.map((field) => {
        const id = `field-${field.name}`;
        const error = errorFor(field.name, errors);
        const value = values[field.name] ?? '';
        const required = field.required !== false;
        const wide = field.type === 'textarea' || field.name === 'nomor_surat_custom';

        return (
          <div key={field.name} className={cn(!compact && wide && 'sm:col-span-2')}>
            <Label htmlFor={id} required={required}>
              {field.label}
            </Label>

            {field.type === 'textarea' ? (
              <Textarea
                id={id}
                rows={field.rows ?? 3}
                maxLength={field.maxLength ?? 500}
                value={value}
                placeholder={field.placeholder}
                aria-invalid={!!error}
                onChange={(event) => onChange(field.name, event.target.value)}
              />
            ) : field.type === 'select' ? (
              <Select
                id={id}
                value={value}
                aria-invalid={!!error}
                onChange={(event) => onChange(field.name, event.target.value)}
              >
                <option value="">Pilih {field.label.toLowerCase()}...</option>
                {(field.name === 'kode_arsip'
                  ? archiveOptions(field)
                  : (field.options ?? []).map((option) => ({ value: option, label: option }))
                ).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                id={id}
                type={field.type === 'date' ? 'date' : 'text'}
                maxLength={field.type === 'date' ? undefined : (field.maxLength ?? 500)}
                value={value}
                placeholder={field.placeholder}
                aria-invalid={!!error}
                onChange={(event) => onChange(field.name, event.target.value)}
              />
            )}

            {field.name === 'nomor_surat_custom' ? (
              <FieldHint>
                {cloudDemo
                  ? 'Kosongkan untuk membuat nomor demo otomatis.'
                  : 'Kosongkan agar sistem mengalokasikan nomor resmi secara otomatis.'}
              </FieldHint>
            ) : null}
            {field.name === 'kode_arsip' ? (
              <FieldHint>Kode klasifikasi menentukan penomoran dan pengarsipan surat.</FieldHint>
            ) : null}
            <FieldError>{error}</FieldError>
          </div>
        );
      })}
    </div>
  );
}
