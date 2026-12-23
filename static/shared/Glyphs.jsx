import React from 'react';

// One hairline icon set for this product. 20px grid, 1.5px strokes, no fills except small dots.
const P = {
  // the meter: ticks running up to the limit post
  overview: <><path d="M3.500 9v6M7 9v6M10.500 9v6" /><path d="M14.500 4v13" strokeWidth="2.600" /></>,
  // a ticket with its key line
  issues: <><path d="M3.5 4h13v12h-13z" /><path d="M6.5 8h7M6.5 12h4" /></>,
  // a tape with events on it
  activity: <><path d="M5 2.5v15" /><path d="M8.5 5h8M8.5 10h5M8.5 15h8" /><circle className="dot" cx="5" cy="5" r="1.9" /><circle className="dot" cx="5" cy="10" r="1.9" /><circle className="dot" cx="5" cy="15" r="1.9" /></>,
  // a plug meeting a socket
  setup: <><path d="M2.5 10H6M14 10h3.500" /><path d="M6 6.500h3.500v7H6zM14 6v8" /><path d="M9.500 8.500H12M9.500 11.500H12" /></>,
  // a coin
  spend: <><circle cx="10" cy="10" r="7" /><path d="M12.300 7.700c-.5-.8-1.300-1.200-2.300-1.200-1.300 0-2.300.6-2.300 1.700 0 2.400 4.700 1.200 4.700 3.700 0 1.100-1.100 1.800-2.400 1.800-1.100 0-2-.5-2.500-1.300M10 5.200v9.600" /></>,
  // an amount held between two clamps
  reserve: <><path d="M4 5v10M16 5v10" /><path d="M4 10h12" strokeDasharray="2.200 2.200" /></>,
  release: <><path d="M4 5v10" /><path d="M7 10h9.500M13.200 6.700 16.500 10l-3.300 3.300" /></>,
  // a raised hand reduced to a speech mark with a plus
  ask: <><path d="M3.500 4h13v9.500H9.500L6 16.700v-3.200H3.500z" /><path d="M10 6.400v4.700M7.650 8.750h4.700" /></>,
  approve: <><circle cx="10" cy="10" r="7" /><path d="M6.800 10.300 9.100 12.600 13.400 7.800" /></>,
  // a measured length
  budget: <><path d="M3 10h14M3 6.500v7M17 6.500v7" /><path d="M7.700 8.500v3M12.300 8.500v3" /></>,
  expire: <><circle cx="10" cy="10" r="7" /><path d="M10 6v4.300l2.800 1.700" /></>,
  // stop
  lock: <><path d="M6.900 2.800h6.200l4.100 4.100v6.200l-4.100 4.100H6.900l-4.100-4.100V6.900z" /><path d="M6.500 10h7" strokeWidth="2.200" /></>,
  close: <path d="M5 5l10 10M15 5 5 15" />,
  arrow: <path d="M4 10h12M11.500 5.500 16 10l-4.500 4.500" />,
  chevron: <path d="M7.500 5l5 5-5 5" />,
  copy: <><path d="M7 7h9.500v9.500H7z" /><path d="M13 7V3.500H3.500V13H7" /></>,
  check: <path d="M4 10.500 8.200 14.700 16 6" />,
};

export function Glyph({ name, size = 20, className = '' }) {
  return (
    <svg className={`gl gl-${name} ${className}`.trim()} width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      {P[name] || P.issues}
    </svg>
  );
}

// Event kind -> glyph, used by every activity list.
export const KIND_GLYPH = {
  spend: 'spend',
  reserve: 'reserve',
  release: 'release',
  'increase-request': 'ask',
  approve: 'approve',
  reject: 'lock',
  budget: 'budget',
  expire: 'expire',
  stop: 'lock',
  ticket: 'issues',
  held: 'reserve',
  confirm: 'approve',
  provider: 'issues',
};

// The mark: ticks run, the post stops them, and the plus is the one thing only a person can add.
export function Logo({ size = 28 }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="#FFCB1F" />
      <g fill="#14161B">
        <rect x="5" y="14" width="2.600" height="11" rx=".6" />
        <rect x="9.200" y="14" width="2.600" height="11" rx=".6" />
        <rect x="13.400" y="14" width="2.600" height="11" rx=".6" />
        <rect x="17.600" y="7" width="3.600" height="18" rx=".8" />
        <path d="M25.100 7h2v2.700h2.700v2h-2.700v2.700h-2v-2.700h-2.700v-2h2.700z" />
      </g>
    </svg>
  );
}
