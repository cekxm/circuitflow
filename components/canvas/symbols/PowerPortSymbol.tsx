import React from 'react';

export const PowerPortSymbol: React.FC<{ className?: string }> = ({ className }) => (
  <g stroke="currentColor" strokeWidth="3" className={className}>
    <line x1="0" y1="-8" x2="0" y2="20" />
    <line x1="-15" y1="-8" x2="15" y2="-8" />
  </g>
);
