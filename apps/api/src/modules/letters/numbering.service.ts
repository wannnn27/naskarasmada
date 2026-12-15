import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppConfigService } from '../../config/app-config.service';

type RawCapable = Pick<Prisma.TransactionClient, '$queryRaw'>;

@Injectable()
export class NumberingService {
  constructor(private readonly config: AppConfigService) {}

  /**
   * Ambil nomor urut berikutnya secara atomik. `INSERT ... ON CONFLICT DO
   * UPDATE` mengunci baris counter sehingga dua permintaan paralel tidak
   * pernah memperoleh nomor yang sama. Nomor yang sudah terpakai tidak
   * dikembalikan walaupun rendering gagal (sama seperti sistem lama).
   *
   * Wajib dipanggil di dalam transaksi yang sama dengan pembuatan surat.
   */
  async allocate(
    client: RawCapable,
    code: string,
    year: number,
  ): Promise<{ letterNumber: string; sequence: number }> {
    const rows = await client.$queryRaw<Array<{ lastSeq: number }>>`
      INSERT INTO "NumberCounter" ("code", "year", "lastSeq", "updatedAt")
      VALUES (${code}, ${year}, 1, now())
      ON CONFLICT ("code", "year") DO UPDATE
      SET "lastSeq" = "NumberCounter"."lastSeq" + 1,
          "updatedAt" = now()
      RETURNING "lastSeq"
    `;
    const sequence = Number(rows[0]?.lastSeq ?? 0);
    return {
      sequence,
      letterNumber: `${code}/${String(sequence).padStart(3, '0')}/${this.config.numberSuffix}/${year}`,
    };
  }

  format(code: string, sequence: number, year: number): string {
    return `${code}/${String(sequence).padStart(3, '0')}/${this.config.numberSuffix}/${year}`;
  }
}
