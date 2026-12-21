import React from 'react';

// The dark chamber: one per view, the same in light and dark Jira.
export default function Stage({ tag, beam = false, className = '', children, ...rest }) {
  return (
    <section className={`stage ${className}`.trim()} {...rest}>
      {beam && <span className="beam" aria-hidden="true"><i /></span>}
      <span className="brackets" aria-hidden="true" />
      {tag && <p className={`tag stage-tag ${tag.kind}`}>{tag.text}</p>}
      {children}
    </section>
  );
}
