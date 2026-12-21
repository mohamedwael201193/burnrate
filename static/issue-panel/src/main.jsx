import React from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import '../../shared/theme.css';
import './panel.css';
import App from './App.jsx';
import { enableTheme } from '../../shared/lib.jsx';

enableTheme(view);
createRoot(document.getElementById('root')).render(<App />);
