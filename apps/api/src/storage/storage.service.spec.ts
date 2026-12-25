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
