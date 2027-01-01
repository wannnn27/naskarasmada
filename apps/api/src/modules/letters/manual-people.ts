import { UnprocessableEntityException } from '@nestjs/common';
import { validateSafeText } from '../../common/utils/text';
import { normalizeText } from '../../common/utils/date';
import type { LetterPerson } from './letter-context.service';

import { identityFields } from './identity-fields';
export { identityFields } from './identity-fields';

// Public forms are self-declared. Never resolve submitted IDs against school records.
export function manualPeople(
  rows: Record<string, string>[],
  category: string,
  limit: number,
  tags: string[],
): LetterPerson[] {
  function invalid(message: string): never {
    throw new UnprocessableEntityException({ message, details: { person: message } });
  }
  if (!rows.length || rows.length > limit) invalid('Jumlah personel tidak sesuai dengan template.');
  const fields = identityFields(category, tags);
  const seen = new Set<string>();
  return rows.map((row, index) => {
    if (Object.keys(row).some((key) => !fields.some((f) => f.name === key)))
      invalid('Kolom identitas tidak sesuai kategori.');
    const values: Record<string, string> = {};
    for (const field of fields) {
      const value = normalizeText(row[field.name] ?? '');
      const error = validateSafeText(value, {
        maxLength: field.maxLength,
        allowEmpty: !field.required,
      });
      if (error) invalid('Personel ' + (index + 1) + ' · ' + field.label + ' ' + error);
      if (value && ['nip', 'nis', 'nisn'].includes(field.name) && !/^\d{1,24}$/.test(value))
        invalid(field.label + ' harus berupa angka.');
      values[field.name] = value;
    }
    const identifier = values.nip || values.nis;
    if (seen.has(identifier)) invalid('Personel yang sama tidak boleh dicantumkan dua kali.');
    seen.add(identifier);
    return {
      kind: category === 'GURU' ? 'EMPLOYEE' : 'STUDENT',
      recordId: null,
      identifier,
      name: values.nama,
      fields: values,
    };
  });
}
