import React from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import '../../shared/theme.css';
import '../../shared/surface.css';
import Gadget from './Gadget.jsx';
import { enableTheme } from '../../shared/theme.js';

enableTheme(view);
createRoot(document.getElementById('root')).render(<Gadget />);
