import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import type { Category, LetterTemplate } from '@/lib/types';
import { TemplateGallery } from './template-gallery';

function example(category: Category, label: string): LetterTemplate {
  return {
    id: category, key: category, category, label, description: '', signer: 'KEPSEK',
    personMode: category === 'UMUM' ? 'NONE' : 'SINGLE',
    isBuiltin: true, active: true, fields: [], maxPeople: null, icon: null, badge: null,
    version: null, versionId: null, versionCreatedAt: null, sourceFilename: null,
  };
}

it('menampilkan layanan guru dan siswa serta mengizinkan publik memilih surat umum', () => {
  const select = vi.fn();
  const templates = [
    example('GURU', 'Surat Cuti'),
    example('MURID', 'Surat Dispensasi'),
    example('UMUM', 'Surat Undangan'),
  ];
  function Gallery() {
    const [category, setCategory] = useState<Category>('UMUM');
    return (
      <TemplateGallery templates={templates} isStaff={false} category={category}
        selectedKey={null} onCategoryChange={setCategory} onSelect={select} />
    );
  }
  render(<Gallery />);
  fireEvent.change(screen.getByLabelText('Cari jenis surat'), { target: { value: 'undangan' } });
  for (const [tab, title] of [[/Guru/, 'Surat Cuti'], [/Siswa/, 'Surat Dispensasi']] as const) {
    fireEvent.click(screen.getByRole('tab', { name: tab }));
    fireEvent.click(screen.getByRole('heading', { name: title }));
    expect(screen.getByText('Dilayani Tata Usaha')).toBeTruthy();
    expect(select).not.toHaveBeenCalled();
  }
  fireEvent.click(screen.getByRole('tab', { name: /Umum/ }));
  fireEvent.click(screen.getByRole('button', { name: /Surat Undangan/ }));
  expect(select).toHaveBeenCalledWith(templates[2]);
});
