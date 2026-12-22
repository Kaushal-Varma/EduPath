(function () {
  'use strict';

  const STAGGER = 60;
  const TILT = 6;
  const MAGNET = 3.5;
  const SPOTLIGHT_RADIUS = 300;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function collectCards(root) {
    const candidates = root.querySelectorAll(
      'main section.bg-surface, main article.bg-surface, main a.bg-surface, main section.bg-surface-secondary, #course-rollup-grid > *'
    );
    const cards = [];
    candidates.forEach(function (el) {
      if (el.closest('[data-glass-navbar]')) return;
      if (el.hasAttribute('data-profile-card') || el.closest('[data-profile-card]')) return;
      // Avoid nesting a bento card inside another bento card unless it's a grid item
      const parentCard = el.parentElement && el.parentElement.closest('.magic-bento__card');
      if (parentCard) return;
      cards.push(el);
    });
    return cards;
  }

  function decorateCard(card) {
    if (card.dataset.mbMounted) return;
    card.dataset.mbMounted = '1';
    card.classList.add('magic-bento__card');

    const light = document.createElement('span');
    light.className = 'magic-bento__light';
    light.setAttribute('aria-hidden', 'true');

    const rim = document.createElement('span');
    rim.className = 'magic-bento__rim';
    rim.setAttribute('aria-hidden', 'true');

    const border = document.createElement('span');
    border.className = 'magic-bento__border';
    border.setAttribute('aria-hidden', 'true');

    card.appendChild(light);
    card.appendChild(rim);
    card.appendChild(border);
  }

  function initMagicBento() {
    const main = document.querySelector('main');
    if (!main || main.dataset.mbRoot) return;
    main.dataset.mbRoot = '1';
    main.classList.add('magic-bento-scope');

    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const motion = !reduced;
    if (motion) main.setAttribute('data-intro', '');

    const pointer = { x: -1e5, y: -1e5, inside: false, down: -1 };
    const light = { x: -1e5, y: -1e5, near: 0, ready: false };
    const states = new WeakMap();
    const wave = { x: 0, y: 0, t: -1, duration: 1.1, reach: 800 };

    let cards = [];
    let rects = [];
    let bounds = null;
    let dirty = true;
    let raf = 0;
    let last = 0;

    function stateFor(card) {
      let s = states.get(card);
      if (!s) {
        s = {
          hot: 0,
          rx: 0,
          ry: 0,
          tx: 0,
          ty: 0,
          vrx: 0,
          vry: 0,
          vtx: 0,
          vty: 0,
          press: 1,
          vpress: 0,
          written: {}
        };
        states.set(card, s);
      }
      return s;
    }

    function write(element, state, name, value) {
      if (state.written[name] === value) return;
      state.written[name] = value;
      element.style.setProperty(name, value);
    }

    function syncCards(animateIntro) {
      cards = collectCards(document);
      cards.forEach(function (card, index) {
        const isNew = !card.dataset.mbMounted;
        decorateCard(card);
        if (isNew && motion && animateIntro) {
          card.setAttribute('data-mb-intro', 'pending');
          card.style.setProperty('--mb-delay', Math.min(index, 12) * STAGGER + 'ms');
          requestAnimationFrame(function () {
            card.setAttribute('data-mb-intro', 'in');
          });
          setTimeout(function () {
            card.style.setProperty('--mb-delay', '0ms');
          }, Math.min(index, 12) * STAGGER + 900);
        }
      });
      dirty = true;
      wake();
    }

    function measure() {
      dirty = false;
      bounds = main.getBoundingClientRect();
      rects = cards.map(function (card) { return card.getBoundingClientRect(); });
    }

    function startWave(x, y, duration) {
      if (!motion || !bounds) return;
      wave.x = x;
      wave.y = y;
      wave.t = 0;
      wave.duration = duration;
      wave.reach =
        Math.max(
          Math.hypot(x - bounds.left, y - bounds.top),
          Math.hypot(x - bounds.right, y - bounds.top),
          Math.hypot(x - bounds.left, y - bounds.bottom),
          Math.hypot(x - bounds.right, y - bounds.bottom)
        ) + 140;
    }

    function frame(now) {
      raf = 0;
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      if (dirty) measure();
      let busy = false;

      const margin = SPOTLIGHT_RADIUS * 0.5;
      const near =
        pointer.inside &&
        bounds &&
        pointer.x > bounds.left - margin &&
        pointer.x < bounds.right + margin &&
        pointer.y > bounds.top - margin &&
        pointer.y < bounds.bottom + margin
          ? 1
          : 0;
      if (!light.ready && near) {
        light.x = pointer.x;
        light.y = pointer.y;
        light.ready = true;
      }
      const follow = 1 - Math.exp(-dt / 0.05);
      light.x += (pointer.x - light.x) * follow;
      light.y += (pointer.y - light.y) * follow;
      const fade = 1 - Math.exp(-dt / (near > light.near ? 0.12 : 0.4));
      light.near += (near - light.near) * fade;
      if (Math.abs(near - light.near) < 0.002) light.near = near;
      else busy = true;
      if (Math.abs(pointer.x - light.x) + Math.abs(pointer.y - light.y) > 0.3) busy = true;

      let waveRadius = 0;
      let waveAlpha = 0;
      if (wave.t >= 0) {
        wave.t += dt;
        const progress = Math.min(1, wave.t / wave.duration);
        waveRadius = wave.reach * (1 - Math.pow(1 - progress, 2.2));
        waveAlpha = Math.pow(1 - progress, 1.3);
        if (progress >= 1) {
          wave.t = -1;
          waveAlpha = 0;
        } else busy = true;
      }

      cards.forEach(function (card, index) {
        const rect = rects[index];
        if (!rect) return;
        const state = stateFor(card);
        const lx = light.x - rect.left;
        const ly = light.y - rect.top;
        const px = pointer.x - rect.left;
        const py = pointer.y - rect.top;
        const inside = pointer.inside && px >= 0 && py >= 0 && px <= rect.width && py <= rect.height;

        const hotTarget = inside ? 1 : 0;
        state.hot += (hotTarget - state.hot) * (1 - Math.exp(-dt / (hotTarget > state.hot ? 0.14 : 0.32)));
        if (Math.abs(hotTarget - state.hot) < 0.002) state.hot = hotTarget;
        else busy = true;

        const u = clamp(px / Math.max(1, rect.width), 0, 1) - 0.5;
        const v = clamp(py / Math.max(1, rect.height), 0, 1) - 0.5;
        const isCompactCard = rect.width < 520 && rect.height < 420 && !card.querySelector('table, form');
        const tilt = inside && motion && isCompactCard;
        const magnet = inside && motion && isCompactCard;
        const targets = [
          tilt ? -v * 2 * TILT : 0,
          tilt ? u * 2 * TILT : 0,
          magnet ? u * 2 * MAGNET : 0,
          magnet ? v * 2 * MAGNET : 0
        ];
        const keys = [
          ['rx', 'vrx'],
          ['ry', 'vry'],
          ['tx', 'vtx'],
          ['ty', 'vty']
        ];
        const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
        const h = dt / steps;
        keys.forEach(function (pair, k) {
          const key = pair[0];
          const velocity = pair[1];
          for (let step = 0; step < steps; step++) {
            state[velocity] += (170 * (targets[k] - state[key]) - 20 * state[velocity]) * h;
            state[key] += state[velocity] * h;
          }
          if (Math.abs(targets[k] - state[key]) < 0.002 && Math.abs(state[velocity]) < 0.01) {
            state[key] = targets[k];
            state[velocity] = 0;
          } else busy = true;
        });

        const pressTarget = pointer.down === index && motion ? 0.988 : 1;
        for (let step = 0; step < steps; step++) {
          state.vpress += (420 * (pressTarget - state.press) - 28 * state.vpress) * h;
          state.press += state.vpress * h;
        }
        if (Math.abs(pressTarget - state.press) < 0.0002 && Math.abs(state.vpress) < 0.001) {
          state.press = pressTarget;
          state.vpress = 0;
        } else busy = true;

        write(card, state, '--mb-x', lx.toFixed(1) + 'px');
        write(card, state, '--mb-y', ly.toFixed(1) + 'px');
        write(card, state, '--mb-near', light.near.toFixed(3));
        write(card, state, '--mb-hot', state.hot.toFixed(3));
        write(card, state, '--mb-rx', state.rx.toFixed(3) + 'deg');
        write(card, state, '--mb-ry', state.ry.toFixed(3) + 'deg');
        write(card, state, '--mb-tx', state.tx.toFixed(2) + 'px');
        write(card, state, '--mb-ty', state.ty.toFixed(2) + 'px');
        write(card, state, '--mb-press', state.press.toFixed(4));
        write(card, state, '--mb-wx', (wave.x - rect.left).toFixed(1) + 'px');
        write(card, state, '--mb-wy', (wave.y - rect.top).toFixed(1) + 'px');
        write(card, state, '--mb-wr', waveRadius.toFixed(1) + 'px');
        write(card, state, '--mb-wa', waveAlpha.toFixed(3));
      });

      if (busy) raf = requestAnimationFrame(frame);
    }

    function wake() {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }

    function cardIndex(target) {
      if (!(target instanceof Element)) return -1;
      const card = target.closest('.magic-bento__card');
      return card ? cards.indexOf(card) : -1;
    }

    window.addEventListener('pointermove', function (event) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.inside = true;
      wake();
    }, { passive: true });

    document.addEventListener('pointerout', function (event) {
      if (event.relatedTarget) return;
      pointer.inside = false;
      pointer.down = -1;
      wake();
    });

    window.addEventListener('pointerdown', function (event) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.inside = true;
      pointer.down = cardIndex(event.target);
      wake();
    }, { passive: true });

    function release() {
      if (pointer.down < 0) return;
      pointer.down = -1;
      wake();
    }
    window.addEventListener('pointerup', release, { passive: true });
    window.addEventListener('pointercancel', release, { passive: true });

    main.addEventListener('click', function (event) {
      const index = cardIndex(event.target);
      if (index < 0) return;
      if (dirty) measure();
      if (event.detail === 0) {
        const rect = cards[index].getBoundingClientRect();
        startWave(rect.left + rect.width / 2, rect.top + rect.height / 2, 1.1);
      } else {
        startWave(event.clientX, event.clientY, 1.1);
      }
      wake();
    });

    const onScrollOrResize = function () {
      dirty = true;
      wake();
    };
    window.addEventListener('scroll', onScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });

    const observer = new MutationObserver(function () {
      syncCards(true);
    });
    observer.observe(main, { childList: true, subtree: true });

    syncCards(true);
    if (motion) {
      setTimeout(function () {
        if (bounds) startWave(bounds.left, bounds.top, 1.6);
        wake();
      }, 240);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMagicBento);
  } else {
    initMagicBento();
  }
})();
