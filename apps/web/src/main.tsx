import { cloudDemo } from '@/lib/cloud-demo';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter, Link } from 'react-router-dom';
import { Toaster } from 'sonner';
import { App } from './app';
import { AppQueryProvider } from './providers/query';
import { SessionProvider } from './providers/session';
import './index.css';

const preview = import.meta.env.MODE === 'preview';
// Cloudflare Pages handles direct navigation to /login and /panduan.
const Router = preview && import.meta.env.BASE_URL !== '/' ? HashRouter : BrowserRouter;
const container = document.getElementById('root');
if (!container) throw new Error('Elemen #root tidak ditemukan');

createRoot(container).render(
  <StrictMode>
    <AppQueryProvider>
      <Router>
        {preview && (
          <p className="sipena-blue px-4 py-2 text-center text-sm font-medium text-white">
            Demo SIPENA
            {cloudDemo && (
              <Link to="/arsip" className="ml-4 underline underline-offset-4">
                Arsip saya
              </Link>
            )}
          </p>
        )}
        <SessionProvider>
          <App />
          <Toaster position="top-right" richColors closeButton />
        </SessionProvider>
      </Router>
    </AppQueryProvider>
  </StrictMode>,
);
