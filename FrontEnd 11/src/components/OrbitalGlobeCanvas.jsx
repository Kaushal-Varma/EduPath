import React, { useEffect, useRef } from 'react';

export default function OrbitalGlobeCanvas() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let rafId = 0;
    let t = 0;

    // Generate deterministic orbital starfield & surface nodes
    const stars = Array.from({ length: 130 }, (_, i) => ({
      x: ((i * 73) % 1000) / 1000,
      y: ((i * 197) % 1000) / 1000,
      r: (i % 3 === 0 ? 1.4 : 0.8),
      alpha: 0.18 + ((i * 29) % 55) / 100,
    }));

    const globeNodes = Array.from({ length: 140 }, (_, i) => {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 140);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      return { phi, theta, kind: i % 9 === 0 ? 'emerald' : i % 13 === 0 ? 'cyan' : 'slate' };
    });

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) {
        rafId = requestAnimationFrame(render);
        return;
      }
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Background starfield
      for (const s of stars) {
        ctx.fillStyle = `rgba(226, 232, 240, ${s.alpha})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Globe center positioned on the right half like NOVA reference
      const cx = w * 0.69;
      const cy = h * 0.44;
      const R = Math.min(w * 0.27, h * 0.48);

      // Outer atmospheric cyan/emerald halo
      const halo = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.22, R * 0.45, cx, cy, R * 1.48);
      halo.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
      halo.addColorStop(0.45, 'rgba(52, 211, 153, 0.14)');
      halo.addColorStop(0.72, 'rgba(15, 23, 42, 0.08)');
      halo.addColorStop(1, 'rgba(5, 7, 11, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.48, 0, Math.PI * 2);
      ctx.fill();

      // Main sphere body with dark illuminated crescent
      const sphereGrad = ctx.createRadialGradient(
        cx - R * 0.36,
        cy - R * 0.34,
        R * 0.08,
        cx + R * 0.2,
        cy + R * 0.25,
        R * 1.1
      );
      sphereGrad.addColorStop(0, 'rgba(226, 244, 248, 0.36)');
      sphereGrad.addColorStop(0.28, 'rgba(52, 211, 153, 0.18)');
      sphereGrad.addColorStop(0.62, 'rgba(15, 23, 38, 0.88)');
      sphereGrad.addColorStop(1, 'rgba(5, 7, 11, 0.98)');

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fillStyle = sphereGrad;
      ctx.fill();

      // Rim highlight
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Clip interior wireframe & constellation nodes
      ctx.clip();
      t += 0.0032;

      // Latitude arcs
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.13)';
      ctx.lineWidth = 0.8;
      for (let lat = -60; lat <= 60; lat += 30) {
        const yOff = Math.sin((lat * Math.PI) / 180) * R;
        const rLat = Math.cos((lat * Math.PI) / 180) * R;
        ctx.beginPath();
        ctx.ellipse(cx, cy + yOff, rLat, rLat * 0.22, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Rotating surface nodes
      for (const n of globeNodes) {
        const th = n.theta + t;
        const x3 = Math.sin(n.phi) * Math.cos(th);
        const y3 = Math.cos(n.phi);
        const z3 = Math.sin(n.phi) * Math.sin(th);
        if (z3 < -0.1) continue;
        const px = cx + x3 * R;
        const py = cy + y3 * R;
        const depthAlpha = Math.max(0.1, (z3 + 0.2) * 0.72);
        if (n.kind === 'emerald') {
          ctx.fillStyle = `rgba(52, 211, 153, ${depthAlpha})`;
          ctx.beginPath();
          ctx.arc(px, py, 2.1, 0, Math.PI * 2);
          ctx.fill();
        } else if (n.kind === 'cyan') {
          ctx.fillStyle = `rgba(56, 189, 248, ${depthAlpha})`;
          ctx.beginPath();
          ctx.arc(px, py, 1.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(226, 232, 240, ${depthAlpha * 0.45})`;
          ctx.beginPath();
          ctx.arc(px, py, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // Tilted orbital ring around globe (like reference image)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.42);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(0, 0, R * 1.38, R * 0.34, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Orbiting satellite node
      const satX = Math.cos(t * 1.7) * R * 1.38;
      const satY = Math.sin(t * 1.7) * R * 0.34;
      ctx.fillStyle = '#34D399';
      ctx.shadowColor = '#34D399';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(satX, satY, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Secondary moonlet foreground sphere (bottom-center of main planet like NOVA)
      const mx = cx - R * 0.14;
      const my = cy + R * 0.88;
      const mr = R * 0.22;
      const moonGrad = ctx.createRadialGradient(mx - mr * 0.35, my - mr * 0.35, 2, mx, my, mr);
      moonGrad.addColorStop(0, 'rgba(226, 232, 240, 0.52)');
      moonGrad.addColorStop(0.55, 'rgba(30, 41, 59, 0.92)');
      moonGrad.addColorStop(1, '#05070B');
      ctx.fillStyle = moonGrad;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 0.9;
      ctx.stroke();

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
