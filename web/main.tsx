import './styles/base.css'; // first, so that every other style can overrule it
import './app/no-eval.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';

createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode><App /></StrictMode>);
