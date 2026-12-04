import React from 'react';
import ReactDOM from 'react-dom/client';
import { initTauriBridge } from './tauriBridge';
import App from './App';
import './index.css';

initTauriBridge();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
