(function () {
  'use strict';

  const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  function initPillNav() {
    const navEl = document.querySelector('header nav[aria-label="Primary navigation"]');
    if (!navEl || navEl.dataset.pillMounted) return;
    navEl.dataset.pillMounted = '1';

    const links = Array.from(navEl.querySelectorAll('a'));
    if (!links.length) return;

    // Spin the Edupath logo icon on hover like PillNav
    const logoLink = document.querySelector('header a[href*="admin_overview_dashboard"]');
    if (logoLink) {
      const iconWrap = logoLink.querySelector('div');
      if (iconWrap) {
        iconWrap.classList.remove('rounded');
        iconWrap.classList.add('rounded-full');
        logoLink.addEventListener('pointerenter', function (event) {
          if (event.pointerType === 'touch' || iconWrap.getAnimations().length) return;
          if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
          iconWrap.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], {
            duration: 900,
            easing: 'cubic-bezier(0.65, 0, 0.25, 1)'
          });
        });
      }
    }

    navEl.className = 'pill-nav overflow-x-auto';
    navEl.setAttribute('data-items', 'plain');

    const bar = document.createElement('div');
    bar.className = 'pill-nav__bar';

    const track = document.createElement('div');
    track.className = 'pill-nav__track';

    const list = document.createElement('ul');
    list.className = 'pill-nav__list';

    const slotRefs = [];

    links.forEach(function (origLink) {
      const li = document.createElement('li');
      li.className = 'pill-nav__slot';

      const a = document.createElement('a');
      a.href = origLink.getAttribute('href') || '#';
      if (origLink.id) a.id = origLink.id;
      if (origLink.hasAttribute('aria-current')) {
        a.setAttribute('aria-current', origLink.getAttribute('aria-current'));
      }
      a.className = 'pill-nav__item';

      const face = document.createElement('span');
      face.className = 'pill-nav__face';
      face.textContent = origLink.textContent.trim();
      a.appendChild(face);
      li.appendChild(a);
      list.appendChild(li);
      slotRefs.push(li);
    });

    const glassPill = document.createElement('div');
    glassPill.className = 'pill-nav__glass-pill';
    glassPill.setAttribute('aria-hidden', 'true');

    const dotEl = document.createElement('span');
    dotEl.className = 'pill-nav__dot';
    dotEl.setAttribute('aria-hidden', 'true');

    const rim = document.createElement('span');
    rim.className = 'pill-nav__rim';

    track.appendChild(glassPill);
    track.appendChild(list);
    track.appendChild(dotEl);
    bar.appendChild(track);
    bar.appendChild(rim);

    navEl.innerHTML = '';
    navEl.appendChild(bar);

    // Mount GlassSurface (cutout: true) onto the tab selection pill
    if (window.EdupathGlass && typeof window.EdupathGlass.attachSurface === 'function') {
      window.EdupathGlass.attachSurface(glassPill, {
        borderRadius: 16,
        tint: '#ffffff',
        tintOpacity: 0.06,
        frost: 2,
        refraction: 2.0,
        depth: 16,
        zoom: 1,
        dispersion: 0.35,
        shine: 3.2,
        lightAngle: 317,
        shadow: 0.25,
        saturation: 1.25,
        brightness: 1.1,
        elasticity: 0.65,
        interactive: false,
        followPointer: true,
        adaptive: false,
        cutout: true,
        intro: false
      });
    }

    const itemEls = slotRefs.map(function (slot) { return slot.querySelector('a'); });
    const observer = new MutationObserver(function (mutations) {
      let changed = false;
      mutations.forEach(function (m) {
        if (m.type === 'attributes' && m.attributeName === 'class') {
          const el = m.target;
          if (!el.classList.contains('pill-nav__item')) {
            el.className = 'pill-nav__item';
          }
        }
        if (m.type === 'attributes' && m.attributeName === 'aria-current') {
          changed = true;
        }
      });
      if (changed) wake();
    });
    itemEls.forEach(function (el) {
      observer.observe(el, { attributes: true, attributeFilter: ['class', 'aria-current'] });
    });

    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bounce = 0.3;
    const stretch = 0.5;
    const state = {
      x0: 0,
      x1: 0,
      v0: 0,
      v1: 0,
      alpha: 0,
      dotX: 0,
      dotVelocity: 0,
      dotAlpha: 0,
      hover: -1,
      focus: false
    };

    const rects = [];
    let raf = 0;
    let last = 0;

    function getActiveIndex() {
      return itemEls.findIndex(function (el) { return el.hasAttribute('aria-current'); });
    }

    function pillTargetIndex() {
      return state.hover >= 0 ? state.hover : getActiveIndex();
    }

    function measure() {
      slotRefs.forEach(function (slot, index) {
        rects[index] = { left: slot.offsetLeft, width: slot.offsetWidth };
      });
    }

    function sync() {
      slotRefs.forEach(function (slot, index) {
        slot.toggleAttribute('data-lit', state.hover === index);
      });
      navEl.toggleAttribute('data-focus', state.focus && state.hover >= 0);
    }

    function render() {
      const width = Math.max(0, state.x1 - state.x0);
      glassPill.style.width = width + 'px';
      glassPill.style.transform = 'translate3d(' + state.x0 + 'px, 0, 0)';
      glassPill.style.opacity = String(state.alpha);

      const pull = clamp(Math.abs(state.dotVelocity) / 700, 0, 2.2);
      dotEl.style.transform = 'translate3d(' + state.dotX + 'px, 0, 0) scaleX(' + (1 + pull) + ')';
      dotEl.style.opacity = String(state.dotAlpha);
    }

    function tick(now) {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const target = rects[pillTargetIndex()];
      const zeta = 1 - 0.55 * bounce;
      const base = 520;
      let busy = false;

      if (target) {
        const t0 = target.left;
        const t1 = target.left + target.width;
        if (state.alpha < 0.02) {
          state.x0 = t0;
          state.x1 = t1;
          state.v0 = 0;
          state.v1 = 0;
        }
        if (reduce) {
          state.x0 = t0;
          state.x1 = t1;
          state.v0 = 0;
          state.v1 = 0;
        } else {
          const direction = Math.sign((t0 + t1) / 2 - (state.x0 + state.x1) / 2);
          const lead = base * (1 + 0.9 * stretch);
          const trail = base * (1 - 0.5 * stretch);
          const k0 = direction < 0 ? lead : direction > 0 ? trail : base;
          const k1 = direction > 0 ? lead : direction < 0 ? trail : base;
          const steps = Math.ceil(dt / (1 / 240));
          const h = dt / steps;
          for (let i = 0; i < steps; i++) {
            state.v0 += (-k0 * (state.x0 - t0) - 2 * zeta * Math.sqrt(k0) * state.v0) * h;
            state.x0 += state.v0 * h;
            state.v1 += (-k1 * (state.x1 - t1) - 2 * zeta * Math.sqrt(k1) * state.v1) * h;
            state.x1 += state.v1 * h;
          }
        }
        state.alpha += (1 - state.alpha) * (reduce ? 1 : 1 - Math.exp(-dt / 0.08));
        busy =
          Math.abs(state.x0 - t0) > 0.05 ||
          Math.abs(state.x1 - t1) > 0.05 ||
          Math.abs(state.v0) > 0.5 ||
          Math.abs(state.v1) > 0.5 ||
          state.alpha < 0.999;
      } else {
        state.alpha += (0 - state.alpha) * (reduce ? 1 : 1 - Math.exp(-dt / 0.08));
        if (state.alpha > 0.002) busy = true;
        else state.alpha = 0;
      }

      const activeIdx = getActiveIndex();
      const dotTarget = activeIdx >= 0 ? rects[activeIdx] : null;
      if (dotTarget) {
        const center = dotTarget.left + dotTarget.width / 2;
        if (state.dotAlpha < 0.02) {
          state.dotX = center;
          state.dotVelocity = 0;
        }
        if (reduce) {
          state.dotX = center;
          state.dotVelocity = 0;
        } else {
          const k = 360;
          const steps = Math.ceil(dt / (1 / 240));
          const h = dt / steps;
          for (let i = 0; i < steps; i++) {
            state.dotVelocity +=
              (-k * (state.dotX - center) - 2 * (1 - 0.5 * bounce) * Math.sqrt(k) * state.dotVelocity) * h;
            state.dotX += state.dotVelocity * h;
          }
        }
        state.dotAlpha += (1 - state.dotAlpha) * (reduce ? 1 : 1 - Math.exp(-dt / 0.1));
        if (Math.abs(state.dotX - center) > 0.05 || Math.abs(state.dotVelocity) > 0.5 || state.dotAlpha < 0.999) {
          busy = true;
        }
      } else {
        state.dotAlpha += (0 - state.dotAlpha) * (reduce ? 1 : 1 - Math.exp(-dt / 0.1));
        if (state.dotAlpha > 0.002) busy = true;
        else state.dotAlpha = 0;
      }

      render();
      if (window.EdupathGlass && typeof window.EdupathGlass.wake === 'function') {
        window.EdupathGlass.wake();
      }
      if (busy) raf = requestAnimationFrame(tick);
    }

    function wake() {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(tick);
      }
    }

    slotRefs.forEach(function (slot, index) {
      slot.addEventListener('pointerenter', function (event) {
        if (event.pointerType === 'touch') return;
        state.hover = index;
        state.focus = false;
        sync();
        wake();
      });
      slot.addEventListener('focusin', function (event) {
        const visible = event.target instanceof Element && event.target.matches(':focus-visible');
        state.focus = visible;
        state.hover = visible ? index : state.hover;
        sync();
        wake();
      });
      slot.addEventListener('focusout', function () {
        if (!state.focus) return;
        state.focus = false;
        state.hover = -1;
        sync();
        wake();
      });
    });

    track.addEventListener('pointerleave', function () {
      if (state.focus) return;
      state.hover = -1;
      sync();
      wake();
    });

    const resizeObserver = new ResizeObserver(function () {
      measure();
      render();
      wake();
    });
    resizeObserver.observe(track);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        measure();
        sync();
        wake();
      }).catch(function () {});
    }

    measure();
    sync();
    render();
    wake();

    if (!reduce) {
      const width = bar.offsetWidth;
      const height = bar.offsetHeight;
      bar.animate(
        [
          { clipPath: 'inset(0px ' + Math.max(0, width - height) + 'px 0px 0px round ' + (height / 2) + 'px)' },
          { clipPath: 'inset(0px 0px 0px 0px round ' + (height / 2) + 'px)' }
        ],
        { duration: 760, delay: 90, easing: EASE_OUT, fill: 'backwards' }
      );
      slotRefs.forEach(function (slot, index) {
        slot.animate(
          [
            { opacity: 0, transform: 'translateX(-10px)' },
            { opacity: 1, transform: 'translateX(0)' }
          ],
          { duration: 560, delay: 200 + index * 50, easing: EASE_OUT, fill: 'backwards' }
        );
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPillNav);
  } else {
    initPillNav();
  }
})();
