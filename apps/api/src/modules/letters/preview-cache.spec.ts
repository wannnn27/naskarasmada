import { PreviewCache } from './preview-cache';

describe('PreviewCache', () => {
  const files = { docx: Buffer.from('word'), pdf: Buffer.from('pdf') };

  it('bounds the combined size of both formats and evicts the oldest first', () => {
    const cache = new PreviewCache(14);
    cache.set('a', files);
    cache.set('b', files);
    cache.set('b', files);
    expect(cache.get('a')?.docx).toBe(files.docx);
    cache.set('c', files);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('b')?.pdf).toBe(files.pdf);
    expect(cache.get('c')?.pdf).toBe(files.pdf);
    cache.set('oversized', { ...files, pdf: Buffer.alloc(15) });
    expect(cache.get('oversized')).toBeUndefined();
    expect(cache.get('b')?.docx).toBe(files.docx);
  });

  it('expires a replacement on its own schedule', () => {
    jest.useFakeTimers();
    try {
      const cache = new PreviewCache(14, 100);
      cache.set('draft', files);
      jest.advanceTimersByTime(75);
      cache.set('draft', files);
      jest.advanceTimersByTime(50);
      expect(cache.get('draft')?.pdf).toBe(files.pdf);
      jest.advanceTimersByTime(51);
      expect(cache.get('draft')).toBeUndefined();
    } finally {
      jest.useRealTimers();
    }
  });
});
