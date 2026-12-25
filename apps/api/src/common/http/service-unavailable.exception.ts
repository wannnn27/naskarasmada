import { ServiceUnavailableException } from '@nestjs/common';

const messages = {
  pdf_busy: 'Konversi PDF sedang sibuk. Unduh Word atau coba lagi dengan nomor yang sama.',
  pdf_unavailable: 'Konversi PDF belum tersedia. Unduh DOCX atau hubungi admin Tata Usaha.',
  pdf_failed: 'Konversi PDF gagal. Dokumen DOCX tetap dapat diunduh.',
  paid_plan_required: 'Layanan AI belum tersedia. Hubungi admin.',
};

// Hanya pesan tetap ini yang boleh menggantikan respons umum 503.
export class PublicServiceUnavailableException extends ServiceUnavailableException {
  constructor(readonly reason: keyof typeof messages) {
    super(messages[reason]);
  }
}
