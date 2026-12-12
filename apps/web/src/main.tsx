import './styles/index.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '@/app/App';
import { loadSession } from '@/features/auth';

// Once, outside React, so StrictMode can't call it twice. Nothing waits for it:
// public pages render straight away (docs/frontend/02-routing-and-auth.md §4).
void loadSession();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
