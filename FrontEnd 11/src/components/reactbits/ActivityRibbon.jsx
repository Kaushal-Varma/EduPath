import React, { useState } from 'react';
import './ActivityRibbon.css';

export default function ActivityRibbon({
  items = [],
  color = '#34d399',
  width = 360,
  height = 105,
  onSelect,
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const safeItems = items.length
    ? items
    : [
        { label: 'Trained Records', value: '3,630', status: 'COMPLETE', meta: 'Known outcomes' },
        { label: 'Enrolled Scored', value: '794', status: 'COMPLETE', meta: '17 programs' },
        { label: 'High-Risk (>70%)', value: '247', status: 'IN PROGRESS', meta: '31.1% flagged' },
        { label: 'ROC-AUC Score', value: '94.5%', status: 'NOMINAL', meta: 'Unseen test n=726' },
      ];

  const handleSelect = (idx) => {
    setActiveIdx(idx);
    if (onSelect) onSelect(safeItems[idx], idx);
  };

  return (
    <div
      className="rb-activity-ribbon"
      style={{
        '--ar-accent': color,
        maxWidth: typeof width === 'number' ? `${width}px` : width,
        minHeight: typeof height === 'number' ? `${height}px` : height,
      }}
    >
      <div className="rb-ar-track" role="tablist" aria-label="Cohort Telemetry Timeline">
        {safeItems.map((item, idx) => {
          const isActive = idx === activeIdx;
          const isDone = item.status === 'COMPLETE';
          return (
            <button
              key={item.label}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => handleSelect(idx)}
              className={`rb-ar-row ${isActive ? 'is-active' : ''}`}
            >
              <span className="rb-ar-rail">
                <span className={`rb-ar-dot ${isActive ? 'active' : isDone ? 'done' : ''}`} />
              </span>
              <span className="rb-ar-main">
                <span className="rb-ar-title">{item.label}</span>
                <span className="rb-ar-sub">{item.meta}</span>
              </span>
              <span className="rb-ar-right">
                <span className="rb-ar-val">{item.value}</span>
                <span className={`rb-ar-status ${isDone ? 'done' : ''}`}>{item.status}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
