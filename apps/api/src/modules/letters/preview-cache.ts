interface PreviewFiles {
  docx: Buffer;
  pdf: Buffer;
}

// Reuse preview bytes in memory without creating an archive entry.
// Evicted files can be rendered again from the validated snapshot.
export class PreviewCache {
  private readonly entries = new Map<string, PreviewFiles & { expiry: NodeJS.Timeout }>();
  private bytes = 0;

  constructor(
    private readonly limit = 32 * 1024 * 1024,
    private readonly ttl = 15 * 60_000,
  ) {}

  get(key: string) {
    return this.entries.get(key);
  }

  set(key: string, files: PreviewFiles) {
    const size = files.docx.length + files.pdf.length;
    if (size > this.limit) return;
    this.remove(key);
    for (const oldest of this.entries.keys()) {
      if (this.bytes + size <= this.limit) break;
      this.remove(oldest);
    }
    const expiry = setTimeout(() => this.remove(key), this.ttl);
    expiry.unref();
    this.entries.set(key, { ...files, expiry });
    this.bytes += size;
  }

  private remove(key: string) {
    const files = this.entries.get(key);
    if (!files) return;
    clearTimeout(files.expiry);
    this.bytes -= files.docx.length + files.pdf.length;
    this.entries.delete(key);
  }
}
