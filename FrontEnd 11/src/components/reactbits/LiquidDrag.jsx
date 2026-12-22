import React, { useRef, useState } from 'react';
import './LiquidDrag.css';

export default function LiquidDrag({ children, className = '' }) {
  const trackRef = useRef(null);
  const dragState = useRef({ active: false, startX: 0, scrollLeft: 0, lastX: 0 });
  const [skewDeg, setSkewDeg] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const onPointerDown = (e) => {
    const el = trackRef.current;
    if (!el) return;
    if (e.target.closest('button, a, input, select')) return;
    dragState.current = {
      active: true,
      startX: e.clientX,
      lastX: e.clientX,
      scrollLeft: el.scrollLeft,
    };
    setIsDragging(true);
  };

  const onPointerMove = (e) => {
    if (!dragState.current.active || !trackRef.current) return;
    const dx = e.clientX - dragState.current.startX;
    const vx = e.clientX - dragState.current.lastX;
    dragState.current.lastX = e.clientX;
    trackRef.current.scrollLeft = dragState.current.scrollLeft - dx * 1.15;
    setSkewDeg(Math.max(-3.5, Math.min(3.5, vx * 0.22)));
  };

  const endDrag = () => {
    dragState.current.active = false;
    setIsDragging(false);
    setSkewDeg(0);
  };

  return (
    <div className={`rb-liquid-drag-wrap ${className}`}>
      <div
        ref={trackRef}
        className={`rb-liquid-drag-track ${isDragging ? 'is-dragging' : ''}`}
        style={{ '--ld-skew': `${skewDeg}deg` }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerLeave={endDrag}
      >
        {children}
      </div>
    </div>
  );
}
