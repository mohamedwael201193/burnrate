import React from 'react';

// One hairline icon set for this product. 20px grid, 1.5px strokes, no fills except small dots.
const P = {
  // three fuses of different length running to one gate line
  overview: <><path d="M16.5 3v14" /><path d="M3 5.5h13M3 10h8M3 14.5h11" /></>,
  // a ticket with its key line
  issues: <><path d="M3.5 4h13v12h-13z" /><path d="M6.5 8h7M6.5 12h4" /></>,
  // a tape with events on it
  activity: <><path d="M5 2.5v15" /><path d="M8.5 5h8M8.5 10h5M8.5 15h8" /><circle className="dot" cx="5" cy="5" r="1.9" /><circle className="dot" cx="5" cy="10" r="1.9" /><circle className="dot" cx="5" cy="15" r="1.9" /></>,
  // a plug meeting a socket
  setup: <><path d="M2.5 10H6M14 10h3.500" /><path d="M6 6.500h3.500v7H6zM14 6v8" /><path d="M9.500 8.500H12M9.500 11.500H12" /></>,
  // a flame drawn as one line
  spend: <><path d="M10 2.500c.6 3.200 4.800 4.700 4.800 9A4.800 4.800 0 0 1 5.200 11.500c0-2.100 1.200-3.300 2-4.700.5 1 .9 1.500 1.700 1.900C9.500 6.800 9.200 4.500 10 2.500z" /></>,
  // a held length of cord between two clamps
  reserve: <><path d="M4 5v10M16 5v10" /><path d="M4 10h12" strokeDasharray="2.200 2.200" /></>,
  release: <><path d="M4 5v10" /><path d="M7 10h9.500M13.200 6.700 16.500 10l-3.300 3.300" /></>,
  // a raised hand reduced to a speech mark with a plus
  ask: <><path d="M3.500 4h13v9.500H9.500L6 16.700v-3.200H3.500z" /><path d="M10 6.400v4.700M7.650 8.750h4.700" /></>,
  approve: <><circle cx="10" cy="10" r="7" /><path d="M6.800 10.300 9.100 12.600 13.400 7.800" /></>,
  // a cord with a measured end
  budget: <><path d="M3 10h14M3 6.500v7M17 6.500v7" /><path d="M7.700 8.500v3M12.300 8.500v3" /></>,
  expire: <><circle cx="10" cy="10" r="7" /><path d="M10 6v4.300l2.800 1.700" /></>,
  // the gate, shut
  lock: <><path d="M4 17V5.500h12V17" /><path d="M8 5.500V15M12 5.500V15M4 11h12" /></>,
  arrow: <path d="M4 10h12M11.500 5.500 16 10l-4.500 4.500" />,
  chevron: <path d="M7.500 5l5 5-5 5" />,
  copy: <><path d="M7 7h9.500v9.500H7z" /><path d="M13 7V3.500H3.500V13H7" /></>,
  check: <path d="M4 10.500 8.200 14.700 16 6" />,
};

// `draw`: strokes draw themselves once when the glyph first appears (used for check and lock only).
export function Glyph({ name, size = 20, draw = false, className = '' }) {
  const body = P[name] || P.issues;
  const cls = `gl${draw ? ' gl-draw' : ''} ${className}`.trim();
  return (
    <svg className={cls} width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      {draw ? withPathLength(body) : body}
    </svg>
  );
}

// pathLength=1 lets the draw keyframe work for any path without measuring it.
function withPathLength(node) {
  if (node.type === 'path') return React.cloneElement(node, { pathLength: 1 });
  if (node.type === React.Fragment) {
    return React.Children.map(node.props.children, withPathLength);
  }
  return node;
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
};

// Logo: a fuse curling in from the left, its ember stopped at a gate.
export function Logo({ size = 28 }) {
  return (
    <svg className="logo" width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" focusable="false">
      <path d="M18 24V6.500h7V24" stroke="var(--text)" strokeWidth="2" />
      <path d="M21.500 6.500V24" stroke="var(--text)" strokeWidth="1.500" />
      <path d="M2.500 9.500C2.500 5.500 9.500 4.500 9.500 9.500c0 5-7 4.500-7 9 0 3.500 5.500 3.200 9 .5" stroke="var(--muted)" strokeWidth="2" />
      <circle cx="13" cy="17.500" r="3.200" fill="var(--ember-fill)" />
      <circle cx="13" cy="17.500" r="1.300" fill="var(--ember-hot)" />
    </svg>
  );
}
