import { expect, it } from 'vitest';
import { demoCatalog, demoPeople, demoSummary } from './portfolio';

it.each(demoCatalog().items)('membuat ringkasan contoh $label', (template) => {
  const fields: Record<string, string> = {};
  for (const field of template.fields) {
    const value = field.default ?? '';
    if (field.required) expect(value.trim()).not.toBe('');
    if (field.options?.length) expect(field.options).toContain(value);
    if (field.maxLength) expect(value.length).toBeLessThanOrEqual(field.maxLength);
    fields[field.name] = value;
  }
  const people =
    template.personMode === 'NONE'
      ? []
      : demoPeople(template.category.toLowerCase(), 'contoh').items;
  const summary = demoSummary(
    template,
    { templateKey: template.key, tanggalSurat: '2026-12-25', fields },
    people,
  );
  expect(summary.number).toContain('DEMO');
  expect(summary.fields.length).toBe(template.fields.length);
  expect(summary.recipients.length).toBe(template.personMode === 'NONE' ? 0 : 1);
});
