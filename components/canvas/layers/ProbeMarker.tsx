import React from 'react';
import { ProbeMarkerLayout } from '../../../services/probeMarker';

interface ProbeMarkerProps {
  layout: ProbeMarkerLayout;
  label: string;
}

export const ProbeMarker: React.FC<ProbeMarkerProps> = ({ layout, label }) => {
  const color = layout.kind === 'voltage' ? '#38bdf8' : '#f59e0b';
  const iconText = layout.kind === 'voltage' ? 'V' : 'I';
  const width = Math.max(52, label.length * 7 + 38);

  return (
    <g pointerEvents="none">
      <line x1={layout.anchor.x} y1={layout.anchor.y} x2={layout.badge.x} y2={layout.badge.y} stroke={color} strokeWidth="1.5" strokeOpacity="0.8" vectorEffect="non-scaling-stroke" />
      <circle cx={layout.anchor.x} cy={layout.anchor.y} r="3.5" fill={color} vectorEffect="non-scaling-stroke" />
      <g transform={`translate(${layout.badge.x}, ${layout.badge.y})`}>
        <rect x="-10" y="-12" width={width} height="24" rx="5" fill="#111827" fillOpacity="0.94" stroke={color} strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
        <circle cx="5" cy="0" r="8" fill={color} fillOpacity="0.22" stroke={color} strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
        <text x="5" y="3.5" textAnchor="middle" fill={color} fontSize="9" fontWeight="700" fontFamily="monospace">{iconText}</text>
        <text x="18" y="3.5" fill="#e5e7eb" fontSize="10.5" fontFamily="monospace" fontWeight="600">{label}</text>
      </g>
    </g>
  );
};
