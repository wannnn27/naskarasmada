import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import { App } from './app';
import { AppQueryProvider } from './providers/query';
import { SessionProvider } from './providers/session';
import './index.css';

const container = document.getElementById('root');
if (!container) throw new Error('Elemen #root tidak ditemukan');

createRoot(container).render(
  <StrictMode>
    <AppQueryProvider>
      <BrowserRouter>
        <SessionProvider>
          <App />
          <Toaster position="top-right" richColors closeButton />
        </SessionProvider>
      </BrowserRouter>
    </AppQueryProvider>
  </StrictMode>,
);
