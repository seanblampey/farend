import './styles/base.css'; // first, so that every other style can overrule it
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { config } from 'zod';
import { App } from './app/App.tsx';

config({ jitless: true }); // it would try out eval first, which the server's content policy blocks and reports

createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode><App /></StrictMode>);
