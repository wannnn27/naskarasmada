import { mkdtemp, mkdir, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { AppConfigService } from '../config/app-config.service';
import { StorageService } from './storage.service';

it('membatasi baca dan tulis ke berkas di bawah root privat', async () => {
  const temp = await mkdtemp(path.join(tmpdir(), 'sipena-storage-'));
  const storageRoot = path.join(temp, 'storage');
  const storage = new StorageService({ storageRoot } as AppConfigService);
  try {
    await mkdir(storageRoot);
    await symlink(temp, path.join(storageRoot, 'outside'), 'junction');
    for (const key of ['../data', 'a/../../data', '/data', 'C:\\data', 'outside/data']) {
      await expect(storage.put(key, Buffer.from('test'))).rejects.toThrow();
      await expect(storage.get(key)).rejects.toThrow();
      await expect(storage.delete(key)).rejects.toThrow();
    }
    await storage.put('letters/abc/file.docx', Buffer.from('test'));
    expect(await storage.get('letters/abc/file.docx')).toEqual(Buffer.from('test'));
    await storage.delete('letters/abc/file.docx');
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

it('menyimpan berkas privat di PostgreSQL tanpa fallback ke disk', async () => {
  const privateFile = {
    upsert: jest.fn(),
    findUnique: jest.fn(),
    deleteMany: jest.fn(),
    findFirst: jest.fn(),
  };
  const config = {
    storageRoot: 'unused',
    storageDriver: 'postgres',
  } as AppConfigService;
  const storage = new StorageService(config, {
    privateFile,
  } as unknown as import('../database/prisma.service').PrismaService);
  await storage.checkReady();
  expect(privateFile.findFirst).toHaveBeenCalled();
  const key = 'letters/test/doc.pdf';
  const bytes = Buffer.from([0, 255, 9]);
  await storage.put(key, bytes);
  expect(privateFile.upsert.mock.calls[0][0].create).toEqual({
    key,
    content: new Uint8Array(bytes),
  });
  privateFile.findUnique.mockResolvedValueOnce({
    content: new Uint8Array(bytes),
  });
  expect(await storage.get(key)).toEqual(bytes);
  await storage.delete(key);
  expect(privateFile.deleteMany).toHaveBeenCalledWith({ where: { key } });
  await expect(storage.get(key)).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(storage.put('../bad', bytes)).rejects.toThrow();
  expect(privateFile.upsert).toHaveBeenCalledTimes(1);
  expect(() => new StorageService(config)).toThrow();
});
