// The GitHub Pages build stays offline. Only the root-hosted Cloudflare demo
// has a dedicated same-origin API and an archive per visitor.
export const cloudDemo = import.meta.env.MODE === 'preview' && import.meta.env.BASE_URL === '/';
