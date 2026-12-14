// web-react/src/main.jsx
// Point d'entrée React : monte App et importe les feuilles de style.
// Utilise App.jsx et les fichiers de styles/.
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles/base.css';
import './styles/login.css';
import './styles/sidebar.css';
import './styles/chat.css';
import './styles/modals.css';
import './styles/debug.css';
import './styles/toasts.css';
import './styles/responsive.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
