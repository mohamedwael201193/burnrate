import React from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import '../../shared/theme.css';
import '../../shared/surface.css';
import RuleForm from '../../shared/RuleForm.jsx';
import { enableTheme } from '../../shared/theme.js';

// Names match the inputs of the ask-for-budget action in manifest.yml.
const FIELDS = [
  { name: 'workItemKey', label: 'Work item', start: '{{issue.key}}', required: true, help: 'Leave {{issue.key}} to ask for the work item the rule runs on.' },
  { name: 'amountUsd', label: 'Amount to ask for, in USD', type: 'number', start: 1, required: true, help: 'At most 1000. A person approves, part-approves or rejects it in the Burnrate panel.' },
  { name: 'reason', label: 'Reason', start: '', help: 'Shown to the person who decides.' },
];

enableTheme(view);
createRoot(document.getElementById('root')).render(<RuleForm fields={FIELDS} />);
