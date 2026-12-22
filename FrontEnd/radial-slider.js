(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const CX = 130;
  const CY = 130;
  const START_DEG = 130;
  const SWEEP_DEG = 280;

  const RINGS = [
    {
      key: 'outer',
      inputId: 'sim-units',
      valId: 'val-units',
      label: '1st Semester Units Approved',
      shortLabel: 'Approved',
      radius: 112,
      color: '#3B82F6',
      minR: 99,
      maxR: 130
    },
    {
      key: 'mid',
      inputId: 'sim-evals',
      valId: 'val-evals',
      label: '1st Semester Units Evaluated',
      shortLabel: 'Evaluated',
      radius: 86,
      color: '#2DD4BF',
      minR: 73,
      maxR: 99
    },
    {
      key: 'inner',
      inputId: 'sim-skipped',
      valId: 'val-skipped',
      label: '1st Semester Units Skipped (No Eval)',
      shortLabel: 'Skipped',
      radius: 60,
      color: '#FB923C',
      minR: 42,
      maxR: 73
    }
  ];

  function polar(cx, cy, r, deg) {
    const rad = (deg * Math.PI) / 180;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  }

  function arcPath(cx, cy, r, a0, a1) {
    const [x0, y0] = polar(cx, cy, r, a0);
    const [x1, y1] = polar(cx, cy, r, a1);
    const large = a1 - a0 > 180 ? 1 : 0;
    return 'M ' + x0.toFixed(2) + ' ' + y0.toFixed(2) + ' A ' + r + ' ' + r + ' 0 ' + large + ' 1 ' + x1.toFixed(2) + ' ' + y1.toFixed(2);
  }

  function initConcentricSlider() {
    const firstInput = document.getElementById('sim-units');
    if (!firstInput) return;
    const container = firstInput.closest('.flex.flex-col.gap-gutter-lg');
    if (!container || container.dataset.radialMounted) return;
    container.dataset.radialMounted = '1';

    const card = document.createElement('div');
    card.className = 'concentric-dial-card';

    const wrap = document.createElement('div');
    wrap.className = 'concentric-dial-wrap';

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 260 260');
    svg.setAttribute('class', 'concentric-dial-svg');

    const center = document.createElement('div');
    center.className = 'concentric-center';
    const centerVal = document.createElement('span');
    centerVal.className = 'concentric-center-val';
    centerVal.textContent = '--';
    const centerLbl = document.createElement('span');
    centerLbl.className = 'concentric-center-lbl';
    centerLbl.textContent = 'Drag a ring';
    center.appendChild(centerVal);
    center.appendChild(centerLbl);

    wrap.appendChild(svg);
    wrap.appendChild(center);

    const legend = document.createElement('div');
    legend.className = 'concentric-legend';

    card.appendChild(wrap);
    card.appendChild(legend);

    let activeRingIdx = 0;
    const ringStates = [];

    RINGS.forEach(function (cfg, rIdx) {
      const input = document.getElementById(cfg.inputId);
      const valSpan = document.getElementById(cfg.valId);
      if (!input || !valSpan) return;

      const origBlock = input.closest('.flex.flex-col.gap-gutter-xs');
      const allRows = origBlock ? origBlock.querySelectorAll(':scope > .flex.justify-between') : [];
      const origCaps = allRows.length > 1 ? allRows[allRows.length - 1] : null;

      const segGroup = document.createElementNS(SVG_NS, 'g');
      const knob = document.createElementNS(SVG_NS, 'circle');
      knob.setAttribute('r', '5.5');
      knob.setAttribute('class', 'concentric-knob concentric-knob--' + cfg.key);

      svg.appendChild(segGroup);
      svg.appendChild(knob);

      // Legend row
      const row = document.createElement('div');
      row.className = 'concentric-row';
      row.setAttribute('tabindex', '0');
      row.setAttribute('role', 'slider');
      row.setAttribute('aria-label', cfg.label);

      const top = document.createElement('div');
      top.className = 'concentric-row-top';

      const title = document.createElement('span');
      title.className = 'concentric-row-title';
      const dot = document.createElement('span');
      dot.className = 'concentric-dot';
      dot.style.background = cfg.color;
      const titleText = document.createElement('span');
      titleText.textContent = cfg.label;
      title.appendChild(dot);
      title.appendChild(titleText);

      valSpan.className = 'concentric-row-val';
      valSpan.style.color = cfg.color;

      top.appendChild(title);
      top.appendChild(valSpan);

      const caps = document.createElement('div');
      caps.className = 'concentric-row-caps';
      if (origCaps) {
        Array.from(origCaps.children).forEach(function (child) {
          caps.appendChild(child);
        });
      }

      input.classList.add('sr-only');
      row.appendChild(top);
      row.appendChild(caps);
      row.appendChild(input);
      legend.appendChild(row);

      if (origBlock && origBlock.parentNode === container) {
        origBlock.remove();
      }

      const rs = {
        cfg: cfg,
        input: input,
        valSpan: valSpan,
        row: row,
        segGroup: segGroup,
        knob: knob,
        lastMax: -1,
        segments: []
      };
      ringStates.push(rs);

      row.addEventListener('click', function () {
        activeRingIdx = rIdx;
        syncAll();
      });

      row.addEventListener('keydown', function (e) {
        const min = parseInt(input.min || '0', 10);
        const max = Math.max(min + 1, parseInt(input.max || '6', 10));
        const cur = parseInt(input.value || '0', 10);
        let next = cur;
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = Math.min(max, cur + 1);
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = Math.max(min, cur - 1);
        else return;
        e.preventDefault();
        e.stopPropagation();
        activeRingIdx = rIdx;
        if (next !== cur) {
          input.value = String(next);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
        }
        syncAll();
      });

      const mo = new MutationObserver(function () {
        syncRing(rs, rIdx);
      });
      mo.observe(valSpan, { childList: true, characterData: true, subtree: true });
      mo.observe(input, { attributes: true, attributeFilter: ['max', 'min', 'value'] });
      input.addEventListener('input', function () { syncRing(rs, rIdx); });
      input.addEventListener('change', function () { syncRing(rs, rIdx); });
    });

    function renderSegments(rs, maxVal) {
      if (maxVal === rs.lastMax && rs.segments.length > 0) return;
      rs.lastMax = maxVal;
      rs.segGroup.innerHTML = '';
      rs.segments = [];
      const count = Math.max(1, maxVal);
      const gapDeg = count > 10 ? 3.5 : 5;
      const stepDeg = SWEEP_DEG / count;

      for (let i = 0; i < count; i++) {
        const a0 = START_DEG + i * stepDeg + gapDeg / 2;
        const a1 = START_DEG + (i + 1) * stepDeg - gapDeg / 2;
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', arcPath(CX, CY, rs.cfg.radius, a0, Math.max(a0 + 1, a1)));
        path.setAttribute('class', 'concentric-seg concentric-seg--off');
        rs.segGroup.appendChild(path);
        rs.segments.push(path);
      }
    }

    function syncRing(rs, rIdx) {
      const min = parseInt(rs.input.min || '0', 10);
      const max = Math.max(min + 1, parseInt(rs.input.max || '6', 10));
      const val = Math.min(max, Math.max(min, parseInt(rs.input.value || '0', 10)));

      renderSegments(rs, max);
      rs.row.setAttribute('aria-valuemin', String(min));
      rs.row.setAttribute('aria-valuemax', String(max));
      rs.row.setAttribute('aria-valuenow', String(val));
      rs.row.setAttribute('data-active', rIdx === activeRingIdx ? '1' : '0');

      rs.segments.forEach(function (seg, idx) {
        const segIndex = idx + 1;
        if (segIndex === val) {
          seg.setAttribute('class', 'concentric-seg concentric-seg--' + rs.cfg.key + '-head');
        } else if (segIndex < val) {
          seg.setAttribute('class', 'concentric-seg concentric-seg--' + rs.cfg.key + '-on');
        } else {
          seg.setAttribute('class', 'concentric-seg concentric-seg--off');
        }
      });

      const frac = max > 0 ? val / max : 0;
      const knobDeg = START_DEG + frac * SWEEP_DEG;
      const [kx, ky] = polar(CX, CY, rs.cfg.radius, knobDeg);
      rs.knob.setAttribute('cx', kx.toFixed(2));
      rs.knob.setAttribute('cy', ky.toFixed(2));

      if (rIdx === activeRingIdx) {
        centerVal.textContent = String(val);
        centerVal.style.color = rs.cfg.color;
        centerLbl.textContent = rs.cfg.shortLabel + ' / ' + max;
      }
    }

    function syncAll() {
      ringStates.forEach(function (rs, idx) {
        syncRing(rs, idx);
      });
    }

    function setRingFromPointer(rs, rIdx, clientX, clientY) {
      const rect = wrap.getBoundingClientRect();
      const dx = clientX - (rect.left + rect.width / 2);
      const dy = clientY - (rect.top + rect.height / 2);
      let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (deg < 0) deg += 360;
      let rel = (deg - START_DEG + 360) % 360;
      if (rel > SWEEP_DEG) {
        rel = rel > SWEEP_DEG + (360 - SWEEP_DEG) / 2 ? 0 : SWEEP_DEG;
      }
      const max = Math.max(1, parseInt(rs.input.max || '6', 10));
      const min = parseInt(rs.input.min || '0', 10);
      const next = Math.min(max, Math.max(min, Math.round((rel / SWEEP_DEG) * max)));
      activeRingIdx = rIdx;
      if (String(next) !== rs.input.value) {
        rs.input.value = String(next);
        rs.input.dispatchEvent(new Event('input', { bubbles: true }));
        rs.input.dispatchEvent(new Event('change', { bubbles: true }));
      }
      syncAll();
    }

    let draggingIdx = -1;
    wrap.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      const rect = wrap.getBoundingClientRect();
      const scale = 260 / Math.max(1, rect.width);
      const dx = (e.clientX - (rect.left + rect.width / 2)) * scale;
      const dy = (e.clientY - (rect.top + rect.height / 2)) * scale;
      const dist = Math.hypot(dx, dy);

      let picked = ringStates.findIndex(function (rs) {
        return dist >= rs.cfg.minR && dist <= rs.cfg.maxR;
      });
      if (picked < 0) {
        picked = dist > 112 ? 0 : 2;
      }
      draggingIdx = picked;
      wrap.setPointerCapture(e.pointerId);
      setRingFromPointer(ringStates[draggingIdx], draggingIdx, e.clientX, e.clientY);
    });

    wrap.addEventListener('pointermove', function (e) {
      if (draggingIdx < 0) return;
      setRingFromPointer(ringStates[draggingIdx], draggingIdx, e.clientX, e.clientY);
    });

    function stopDrag(e) {
      if (draggingIdx < 0) return;
      draggingIdx = -1;
      try { wrap.releasePointerCapture(e.pointerId); } catch (_err) {}
    }
    wrap.addEventListener('pointerup', stopDrag);
    wrap.addEventListener('pointercancel', stopDrag);

    container.prepend(card);
    syncAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initConcentricSlider);
  } else {
    initConcentricSlider();
  }
})();
