import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { config } from 'zod';
import { App } from './app/App.tsx';
import './styles/base.css';

config({ jitless: true }); // it would try out eval first, which the server's content policy blocks and reports

createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode><App /></StrictMode>);
