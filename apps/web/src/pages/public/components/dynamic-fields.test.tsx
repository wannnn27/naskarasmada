import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DynamicFields } from './dynamic-fields';
import type { LetterField } from '@/lib/types';

const FIELDS: LetterField[] = [
  { name: 'tanggal_surat', label: 'Tanggal Surat', type: 'date', required: true },
  {
    name: 'kode_arsip',
    label: 'Kode Klasifikasi Arsip',
    type: 'select',
    required: true,
    options: ['000 - Surat Umum', '00.1.2 - Kegiatan Sekolah'],
  },
  { name: 'keperluan', label: 'Keperluan', type: 'textarea', required: true, maxLength: 500 },
];

describe('DynamicFields', () => {
  it('merender field dan memanggil onChange saat nilai berubah', () => {
    const onChange = vi.fn();
    render(
      <DynamicFields
        fields={FIELDS}
        values={{ tanggal_surat: '2026-02-03', kode_arsip: '000', keperluan: '' }}
        errors={{}}
        onChange={onChange}
      />,
    );

    fireEvent.change(screen.getByLabelText(/Keperluan/), { target: { value: 'Studi tiru' } });
    expect(onChange).toHaveBeenCalledWith('keperluan', 'Studi tiru');

    fireEvent.change(screen.getByLabelText(/Tanggal Surat/), {
      target: { value: '2026-02-04' },
    });
    expect(onChange).toHaveBeenCalledWith('tanggal_surat', '2026-02-04');
  });

  it('memisahkan kode arsip dari label keterangan pada opsi select', () => {
    const onChange = vi.fn();
    render(
      <DynamicFields
        fields={FIELDS}
        values={{}}
        errors={{}}
        onChange={onChange}
      />,
    );

    const select = screen.getByLabelText(/Kode Klasifikasi Arsip/) as HTMLSelectElement;
    const values = Array.from(select.options).map((option) => option.value);
    expect(values).toEqual(['', '000', '00.1.2']);
  });

  it('menampilkan pesan error untuk field terkait', () => {
    render(
      <DynamicFields
        fields={FIELDS}
        values={{}}
        errors={{ 'fields.keperluan': 'keperluan wajib diisi' }}
        onChange={() => undefined}
      />,
    );
    expect(screen.getByText('keperluan wajib diisi')).toBeInTheDocument();
  });
});
