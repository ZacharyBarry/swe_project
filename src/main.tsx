import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { HostedApp } from './HostedApp';
import { hostedMode } from './hostedApi';
import { localDemoMode } from './features/demo/demoMode';
import './styles.css';
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {hostedMode && !localDemoMode ? <HostedApp /> : <App />}
  </React.StrictMode>
);
