(function () {
  'use strict';

  const STORAGE_KEY = 'edupath_liquid_nav';
  const PAGES = [
    { match: 'admin_overview_dashboard', href: '../admin_overview_dashboard/code.html', title: 'Overview' },
    { match: 'teacher_early_warning_triage', href: '../teacher_early_warning_triage/code.html', title: 'Student Triage' },
    { match: 'student_risk_profile_intervention_gate', href: '../student_risk_profile_intervention_gate/code.html', title: 'Student Profile' },
    { match: 'interactive_what_if_risk_simulator', href: '../interactive_what_if_risk_simulator/code.html', title: 'Simulator' },
    { match: 'model_data_feedback_loop', href: '../model_data_feedback_loop/code.html', title: 'Model & Data' }
  ];

  const vertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

  const fragment = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 fragColor;
uniform sampler2D titleTex;
uniform vec4 bgA, bgB;
uniform vec2 titleMetrics;
uniform vec3 effects;
uniform float aspect, progress, velocity, dir;

float bell(float x) { return exp(-x * x); }

vec4 layer(sampler2D tex, vec2 p, float split, vec4 base) {
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec4 c = textureGrad(tex, p, dx, dy);
  if (split < 0.00005) return vec4(c.rgb + base.rgb * (1.0 - c.a), max(c.a, base.a));
  vec4 r = textureGrad(tex, p - vec2(split, 0.0), dx, dy);
  vec4 b = textureGrad(tex, p + vec2(split, 0.0), dx, dy);
  vec3 rgb = vec3(r.r, c.g, b.b) + base.rgb * (1.0 - vec3(r.a, c.a, b.a));
  float a = max(max(r.a, max(c.a, b.a)), base.a);
  return vec4(rgb, a);
}

void main() {
  float amount = smoothstep(0.0, 0.18, min(progress, 1.0 - progress));
  float speed = clamp(velocity, -3.0, 3.0);
  float u = dir > 0.0 ? uv.x : 1.0 - uv.x;
  float y = uv.y - 0.5;
  float bow = bell(y * 3.45);
  float curl = cos(uv.y * 6.28 - 0.45) * 0.017;
  float edge = 1.125 - 1.25 * progress + amount * (curl + 0.035 * speed - 0.185 * tanh(speed * 0.62) * bow);
  float d = u - edge;
  float w = 1.0 + 0.08 * sin(uv.y * 5.4 - progress * 4.0) - 0.16 * bow;
  float x = d / w;
  float lens = bell(x * (14.0 + 2.0 * bow));
  float band = bell(x * 6.2);

  vec2 p = uv;
  p.x += (x * 1.22 * lens - 0.004 * sin(x * 48.0) * band + 0.012 * speed * band) * amount * effects.x * dir;
  p.y += (y * 0.023 * lens + 0.013 * sin(uv.y * 7.5 + x * 21.0) * band) * amount * effects.x;
  float split = (0.006 * lens + 0.0018 * band) * effects.y * amount;

  float mixEdge = smoothstep(-0.028, 0.028, d);
  vec4 colorA = bgA;
  vec4 colorB = bgB;

  if (bgB.a > 0.5) {
    float scale = min(1.0, aspect / 1.9);
    float offset = progress - 1.0;
    vec2 t = (p - vec2(0.5 - offset * 0.2422 * dir, 0.48 + 0.05 * (1.0 - scale))) * vec2(aspect, 1.0);
    float textWidth = min(0.28 * scale * titleMetrics.x, 0.72 * aspect);
    vec2 q = t / max(0.001, textWidth) * vec2(1.0, titleMetrics.y) + 0.5;
    colorB = layer(titleTex, q, split / max(0.001, textWidth), bgB);
  } else {
    float scale = min(1.0, aspect / 1.9);
    float offset = progress;
    vec2 t = (p - vec2(0.5 - offset * 0.2422 * dir, 0.48 + 0.05 * (1.0 - scale))) * vec2(aspect, 1.0);
    float textWidth = min(0.28 * scale * titleMetrics.x, 0.72 * aspect);
    vec2 q = t / max(0.001, textWidth) * vec2(1.0, titleMetrics.y) + 0.5;
    colorA = layer(titleTex, q, split / max(0.001, textWidth), bgA);
  }

  vec4 color = mix(colorA, colorB, mixEdge);
  float ridge = x + 0.023 * cos(uv.y * 6.28) + 0.008 + 0.008 * sin(uv.y * 14.0);
  float glint = smoothstep(-1.25, 1.25, speed);
  float gleam = 0.19 * bell(ridge * 63.0) + 0.095 * bell(ridge * 34.0);
  gleam += mix(0.23, 0.035, glint) * bell((ridge + 0.083) * 90.0);
  gleam += mix(0.052, 0.223, glint) * bell((ridge - 0.134) * 92.0);
  gleam += 0.075 * bell((ridge - 0.207) * 52.0) + 0.061 * bell((ridge + 0.174) * 44.0);
  vec3 highlight = amount * effects.z * (gleam * (1.0 - color.rgb * 0.62) + 0.13 * band * (0.53 - color.rgb));
  color.rgb = clamp(color.rgb + highlight * max(color.a, amount), 0.0, 1.0);
  color.a = clamp(max(color.a, amount * (gleam * 1.4 + band * 0.35)), 0.0, 1.0);
  fragColor = color;
}`;

  const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

  function currentPageIndex() {
    const path = window.location.pathname;
    const idx = PAGES.findIndex(p => path.includes(p.match));
    return idx >= 0 ? idx : 0;
  }

  function makeProgram(gl) {
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment]
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }
    gl.useProgram(program);
    return program;
  }

  function runLiquidSweep(titleText, mode, direction, onDone) {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      if (onDone) onDone();
      return;
    }

    document.querySelectorAll('.liquid-transition-overlay').forEach(function (el) {
      el.remove();
    });
    const overlay = document.createElement('div');
    overlay.className = 'liquid-transition-overlay';
    const canvas = document.createElement('canvas');
    canvas.className = 'liquid-transition-overlay__canvas';
    overlay.appendChild(canvas);
    document.body.appendChild(overlay);

    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: false, antialias: false, depth: false });
    if (!gl) {
      overlay.remove();
      if (onDone) onDone();
      return;
    }

    const program = makeProgram(gl);
    if (!program) {
      overlay.remove();
      if (onDone) onDone();
      return;
    }

    const u = {};
    ['aspect', 'progress', 'velocity', 'dir', 'bgA', 'bgB', 'titleMetrics', 'effects'].forEach(k => {
      u[k] = gl.getUniformLocation(program, k);
    });
    gl.uniform1i(gl.getUniformLocation(program, 'titleTex'), 0);

    const buffer = document.createElement('canvas');
    buffer.width = 1024;
    buffer.height = 256;
    const ctx = buffer.getContext('2d');
    ctx.clearRect(0, 0, buffer.width, buffer.height);
    ctx.font = '700 124px "Source Sans 3", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F8FAFC';
    ctx.fillText(titleText || 'Edupath', buffer.width / 2, buffer.height / 2);

    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);

    const durationMs = 850;
    const holdMs = mode === 'out' ? 220 : 0;
    const start = performance.now();
    const bgDark = [11 / 255, 13 / 255, 18 / 255, 1];
    const bgClear = [11 / 255, 13 / 255, 18 / 255, 0];

    function render(now) {
      const t = clamp((now - start) / durationMs, 0, 1);
      // Quintic smootherstep for silky acceleration and deceleration
      const ease = t * t * t * (t * (t * 6 - 15) + 10);
      const vel = Math.sin(t * Math.PI) * 1.15 * direction;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(window.innerWidth * dpr));
      const h = Math.max(1, Math.round(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(u.aspect, w / h);
      gl.uniform1f(u.progress, ease);
      gl.uniform1f(u.velocity, vel);
      gl.uniform1f(u.dir, direction);
      gl.uniform4fv(u.bgA, mode === 'out' ? bgClear : bgDark);
      gl.uniform4fv(u.bgB, mode === 'out' ? bgDark : bgClear);
      gl.uniform2f(u.titleMetrics, 4.2, buffer.width / buffer.height);
      gl.uniform3f(u.effects, 0.78, 0.85, 0.9);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (t < 1) {
        requestAnimationFrame(render);
      } else {
        gl.deleteTexture(tex);
        gl.deleteProgram(program);
        if (mode === 'in') overlay.remove();
        if (onDone) {
          if (holdMs > 0) setTimeout(onDone, holdMs);
          else onDone();
        }
      }
    }

    requestAnimationFrame(render);
  }

  function navigateWithLiquid(href, titleText, direction) {
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ title: titleText || 'Edupath', dir: direction, ts: Date.now() })
      );
    } catch (_err) {}

    runLiquidSweep(titleText, 'out', direction, function () {
      window.location.href = href;
    });
  }

  function initLiquidTransitions() {
    // Play incoming half of LiquidDrag transition if arriving from another Edupath page
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        sessionStorage.removeItem(STORAGE_KEY);
        const data = JSON.parse(raw);
        if (data && Date.now() - data.ts < 4000) {
          runLiquidSweep(data.title, 'in', data.dir || 1);
        }
      }
    } catch (_err) {}

    // Intercept all internal page link clicks (navbar, KPI cards, program cards, buttons, back links)
    document.addEventListener('click', function (event) {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const link = event.target.closest('a[href]');
      if (!link) return;
      if (link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
      const href = link.getAttribute('href');
      if (!href || /^(mailto:|tel:|javascript:)/i.test(href)) return;
      if (/^https?:\/\//i.test(href)) {
        try {
          if (new URL(href).origin !== window.location.origin) return;
        } catch (_e) {
          return;
        }
      }

      const curIdx = currentPageIndex();
      if (href === '#feedback-loop') {
        event.preventDefault();
        runLiquidSweep('Feedback Loop', 'out', 1, function () {
          window.location.hash = '#feedback-loop';
          const el = document.getElementById('feedback-loop');
          if (el) el.scrollIntoView();
          runLiquidSweep('Feedback Loop', 'in', 1);
        });
        return;
      }
      if (href.startsWith('#')) return;

      const targetIdx = PAGES.findIndex(p => href.includes(p.match));
      if (targetIdx === curIdx && !href.includes('#')) {
        if (window.location.hash === '#feedback-loop') {
          event.preventDefault();
          runLiquidSweep('Model & Data', 'out', -1, function () {
            history.replaceState(null, '', window.location.pathname + window.location.search);
            window.dispatchEvent(new HashChangeEvent('hashchange'));
            window.scrollTo({ top: 0 });
            runLiquidSweep('Model & Data', 'in', -1);
          });
        }
        return;
      }

      event.preventDefault();
      const dir = targetIdx >= 0 && targetIdx < curIdx ? -1 : 1;
      const isNavLink = Boolean(link.closest('header nav'));
      const title =
        targetIdx >= 0
          ? isNavLink
            ? link.textContent.trim() || PAGES[targetIdx].title
            : PAGES[targetIdx].title
          : 'Edupath';
      navigateWithLiquid(href, title, dir);
    });

    // Keyboard navigation with Left / Right Arrow keys (non-draggable)
    document.addEventListener('keydown', function (event) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;

      const active = document.activeElement;
      if (active && (/^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName) || active.isContentEditable)) {
        return;
      }

      event.preventDefault();
      const curIdx = currentPageIndex();
      const step = event.key === 'ArrowRight' ? 1 : -1;
      const nextIdx = (curIdx + step + PAGES.length) % PAGES.length;
      const target = PAGES[nextIdx];
      navigateWithLiquid(target.href, target.title, step);
    });
  }

  window.EdupathLiquid = {
    navigate: navigateWithLiquid
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLiquidTransitions);
  } else {
    initLiquidTransitions();
  }
})();
