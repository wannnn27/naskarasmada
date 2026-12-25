import { AppConfigService } from '../../config/app-config.service';
import { NumberingService } from './numbering.service';

describe('NumberingService', () => {
  const config = { numberSuffix: 'SMADA' } as AppConfigService;
  const service = new NumberingService(config);

  it('memformat nomor dengan urutan tiga digit', () => {
    expect(service.format('000', 1, 2026)).toBe('000/001/SMADA/2026');
    expect(service.format('00.1.2', 42, 2026)).toBe('00.1.2/042/SMADA/2026');
    expect(service.format('000', 1234, 2026)).toBe('000/1234/SMADA/2026');
  });

  it('mengalokasikan nomor berikutnya dari hasil counter atomik', async () => {
    const queryRaw = jest.fn().mockResolvedValue([{ lastSeq: 7 }]);
    const result = await service.allocate({ $queryRaw: queryRaw } as never, '000', 2026);
    expect(result).toEqual({
      sequence: 7,
      letterNumber: '000/007/SMADA/2026',
    });
    expect(queryRaw).toHaveBeenCalledTimes(1);
    const [sql, ...params] = queryRaw.mock.calls[0];
    expect(Array.isArray(sql.raw)).toBe(true);
    expect(params).toEqual(['000', 2026]);
    expect(sql.join('')).not.toContain('000');
  });
});
