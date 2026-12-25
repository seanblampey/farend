import './styles/base.css'; // first, so that every other style can overrule it
import './app/no-eval.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { ignoreStrays } from './ui/twice.ts';

ignoreStrays(window);
// A browser that is too old has been told so by old.js.
if (!document.documentElement.hasAttribute('data-old')) createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode><App /></StrictMode>);
