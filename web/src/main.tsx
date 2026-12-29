import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/themes.css';

const savedTheme = localStorage.getItem('sonora-theme') || 'dark';
document.documentElement.setAttribute('data-theme', savedTheme);

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
