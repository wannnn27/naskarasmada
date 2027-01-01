import { readFile, writeFile } from 'node:fs/promises';

// The interactive demo needs its own same-origin API. The static demo stays offline.
const cloudflare = process.argv.includes('--cloudflare');
const out = new URL(cloudflare ? './dist-cloudflare/' : './dist/', import.meta.url);
const index = new URL('index.html', out);
const html = await readFile(index, 'utf8');
const policy = `connect-src ${cloudflare ? "'self'" : "'none'"}; form-action 'none'; object-src 'none'; base-uri 'none'`;
const title = 'Demo SIPENA | Persuratan SMAN 2 Wonosari';
const description =
  'Coba pembuatan surat dan jelajahi dasbor tata usaha SMAN 2 Wonosari dengan data contoh.';
const page = html
  .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
  .replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
    `<meta name="description" content="${description}" />`,
  )
  .replace(
    '<head>',
    `<head>
    <meta http-equiv="Content-Security-Policy" content="${policy}">
    <meta property="og:type" content="website">
    <meta property="og:title" content="${title}">
    <meta property="og:description" content="${description}">
    <meta property="og:locale" content="id_ID">`,
  );
await writeFile(index, page);

if (cloudflare) {
  await writeFile(
    new URL('_headers', out),
    `/*
  Content-Security-Policy: ${policy}; frame-ancestors 'none'
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Robots-Tag: noindex, nofollow
/assets/*
  Cache-Control: public, max-age=31536000, immutable
`,
  );
} else {
  await writeFile(new URL('.nojekyll', out), '');
}
