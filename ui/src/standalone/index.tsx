// Standalone Operation's page: erxes-ui's fonts and styles, which web provides inside erxes.
import 'erxes-ui/fonts.css';
import 'erxes-ui/styles.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';

const root = document.getElementById('root');

if (!root) throw new Error('index.html has no #root element');

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
