import React, { useRef } from 'react';
import './BorderGlow.css';

export default function BorderGlow({
  children,
  className = '',
  style = {},
  backgroundColor = '#0A0D14',
  colors = ['#38bdf8', '#34d399', '#94a3b8'],
  glowColor = '195 80 70',
  borderRadius = 24,
  onClick,
  ...rest
}) {
  const cardRef = useRef(null);

  const handlePointerMove = (e) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    el.style.setProperty('--bg-mx', `${x}px`);
    el.style.setProperty('--bg-my', `${y}px`);
    el.style.setProperty('--bg-hover', '1');
  };

  const handlePointerLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty('--bg-hover', '0');
  };

  const inlineStyle = {
    '--bg-surface': backgroundColor,
    '--bg-c1': colors[0] || '#38bdf8',
    '--bg-c2': colors[1] || '#34d399',
    '--bg-c3': colors[2] || '#94a3b8',
    '--bg-glow-hsl': glowColor,
    '--bg-radius': typeof borderRadius === 'number' ? `${borderRadius}px` : borderRadius,
    ...style,
  };

  return (
    <div
      ref={cardRef}
      className={`rb-border-glow ${className}`}
      style={inlineStyle}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onClick={onClick}
      {...rest}
    >
      <div className="rb-border-glow-ring" aria-hidden="true" />
      <div className="rb-border-glow-inner">{children}</div>
    </div>
  );
}
