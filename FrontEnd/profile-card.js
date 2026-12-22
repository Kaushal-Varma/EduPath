(function () {
  'use strict';

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function initProfileCard() {
    const body = document.querySelector('[data-profile-card]');
    if (!body || body.dataset.pcMounted) return;
    body.dataset.pcMounted = '1';

    // Wrap the card in a perspective container (.profile-card)
    const root = document.createElement('div');
    root.className = 'profile-card';
    body.parentNode.insertBefore(root, body);
    root.appendChild(body);

    body.classList.add('profile-card__body');

    const sheen = document.createElement('span');
    sheen.className = 'profile-card__sheen';
    sheen.setAttribute('aria-hidden', 'true');

    const holo = document.createElement('span');
    holo.className = 'profile-card__holo';
    holo.setAttribute('aria-hidden', 'true');

    const glare = document.createElement('span');
    glare.className = 'profile-card__glare';
    glare.setAttribute('aria-hidden', 'true');

    const shade = document.createElement('span');
    shade.className = 'profile-card__shade';
    shade.setAttribute('aria-hidden', 'true');

    const rim = document.createElement('span');
    rim.className = 'profile-card__rim';
    rim.setAttribute('aria-hidden', 'true');

    body.appendChild(sheen);
    body.appendChild(holo);
    body.appendChild(glare);
    body.appendChild(shade);
    body.appendChild(rim);

    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tiltStrength = 10;
    const size = { width: root.offsetWidth, height: root.offsetHeight };
    const x = { p: 0, v: 0, target: 0 };
    const y = { p: 0, v: 0, target: 0 };
    const light = { p: 0, target: 0 };
    let raf = 0;
    let last = 0;
    let slowUntil = 0;
    let touchId = null;

    function write() {
      const angle = reduced ? 0 : tiltStrength;
      const tilt = Math.min(1, Math.hypot(x.p, y.p));
      const style = root.style;
      style.setProperty('--pc-light-x', ((x.p + 1) * 0.5 * size.width).toFixed(1) + 'px');
      style.setProperty('--pc-light-y', ((y.p + 1) * 0.5 * size.height).toFixed(1) + 'px');
      style.setProperty('--pc-pointer-x', ((x.p + 1) * 50).toFixed(2) + '%');
      style.setProperty('--pc-pointer-y', ((y.p + 1) * 50).toFixed(2) + '%');
      style.setProperty('--pc-band-x', (50 + x.p * 15).toFixed(2) + '%');
      style.setProperty('--pc-band-y', (50 + y.p * 15).toFixed(2) + '%');
      style.setProperty('--pc-rotate-x', (y.p * angle).toFixed(3) + 'deg');
      style.setProperty('--pc-rotate-y', (-x.p * angle).toFixed(3) + 'deg');
      style.setProperty('--pc-reach', tilt.toFixed(4));
      style.setProperty('--pc-tilt', (tilt * light.p).toFixed(4));
      style.setProperty('--pc-active', light.p.toFixed(4));
    }

    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      const slow = now < slowUntil;
      const stiffness = slow ? 24 : 120;
      const damping = slow ? 9 : 16;
      const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        [x, y].forEach(function (axis) {
          axis.v += (stiffness * (axis.target - axis.p) - damping * axis.v) * h;
          axis.p += axis.v * h;
        });
      }
      const tau = light.target > light.p ? 0.18 : slow ? 0.9 : 0.45;
      light.p += (light.target - light.p) * (1 - Math.exp(-dt / tau));
      write();

      const moving =
        Math.abs(x.target - x.p) > 0.0005 ||
        Math.abs(y.target - y.p) > 0.0005 ||
        Math.abs(x.v) > 0.0005 ||
        Math.abs(y.v) > 0.0005 ||
        Math.abs(light.target - light.p) > 0.002;
      if (moving) {
        raf = requestAnimationFrame(frame);
      } else {
        x.p = x.target;
        y.p = y.target;
        light.p = light.target;
        write();
        raf = 0;
      }
    }

    function wake() {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }

    function aim(nx, ny, on) {
      if (on === undefined) on = true;
      x.target = clamp(nx, -1, 1);
      y.target = clamp(ny, -1, 1);
      light.target = on ? 1 : 0;
      slowUntil = 0;
      wake();
    }

    function aimAt(event) {
      const rect = root.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      aim(((event.clientX - rect.left) / rect.width) * 2 - 1, ((event.clientY - rect.top) / rect.height) * 2 - 1);
    }

    function release() {
      aim(0, 0, false);
    }

    root.addEventListener('pointerenter', function (event) {
      if (event.pointerType === 'mouse') aimAt(event);
    });
    root.addEventListener('pointermove', function (event) {
      if (event.pointerType === 'mouse' || event.pointerId === touchId) aimAt(event);
    });
    root.addEventListener('pointerleave', function (event) {
      if (event.pointerType === 'mouse') release();
    });
    root.addEventListener('pointerdown', function (event) {
      if (event.pointerType === 'mouse') return;
      touchId = event.pointerId;
      aimAt(event);
    });
    root.addEventListener('pointerup', function (event) {
      if (event.pointerId !== touchId) return;
      touchId = null;
      release();
    });
    root.addEventListener('pointercancel', function (event) {
      if (event.pointerId !== touchId) return;
      touchId = null;
      release();
    });

    const observer = new ResizeObserver(function () {
      size.width = root.offsetWidth;
      size.height = root.offsetHeight;
      write();
    });
    observer.observe(root);

    if (!reduced) {
      x.p = 0.62;
      y.p = -0.55;
      light.p = 1;
      slowUntil = performance.now() + 1400;
      write();
      wake();
    } else {
      write();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initProfileCard);
  } else {
    initProfileCard();
  }
})();
