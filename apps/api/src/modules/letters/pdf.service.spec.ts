import { ServiceUnavailableException } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { PdfService } from './pdf.service';

it('menggabungkan DOCX identik, menolak beban berlebih, lalu pulih setelah gagal', async () => {
  const service = new PdfService({} as AppConfigService);
  const conversion = jest.spyOn(
    service as unknown as { runConversion: (input: Buffer, key: string) => Promise<Buffer> },
    'runConversion',
  );
  let fail!: (error: Error) => void;
  conversion
    .mockReturnValueOnce(
      new Promise<Buffer>((_, reject) => {
        fail = reject;
      }),
    )
    .mockResolvedValueOnce(Buffer.from('PDF'));
  const a = service.convert(Buffer.from('A'), 'sample');
  const b = service.convert(Buffer.from('A'), 'sample');
  await expect(service.convert(Buffer.from('B'), 'sample')).rejects.toBeInstanceOf(
    ServiceUnavailableException,
  );
  expect(conversion).toHaveBeenCalledTimes(1);
  fail(new Error('timeout'));
  await expect(a).rejects.toThrow('timeout');
  await expect(b).rejects.toThrow('timeout');
  await expect(service.convert(Buffer.from('B'), 'sample')).resolves.toEqual(Buffer.from('PDF'));
  expect(conversion).toHaveBeenCalledTimes(2);
});
