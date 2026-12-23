import React from 'react';
import { createRoot } from 'react-dom/client';
import { view } from '@forge/bridge';
import '../../shared/theme.css';
import '../../shared/surface.css';
import RuleForm from '../../shared/RuleForm.jsx';
import { enableTheme } from '../../shared/theme.js';

// Names match the inputs of the check-ticket-budget action in manifest.yml.
const FIELDS = [
  { name: 'workItemKey', label: 'Work item', start: '{{issue.key}}', required: true, help: 'Leave {{issue.key}} to check the work item the rule runs on.' },
  { name: 'stopWhenRefused', label: 'Stop the rule when Burnrate would refuse Done', type: 'checkbox', start: true, help: 'The reason is written to the rule’s audit log. Unticked, the rule goes on and can read the result.' },
];

enableTheme(view);
createRoot(document.getElementById('root')).render(<RuleForm fields={FIELDS} />);
