/* ==========================================================================
   Gym Fernando — Interactive Geometric Particle Constellation Background
   Delicate blue particle nodes linked by fine geometric lines that drift
   freely in all directions when idle and connect/flow smoothly with cursor.
   ========================================================================== */

(function (global) {
  'use strict';

  function initParticlesBackground() {
    const canvas = document.getElementById('bg-orbs-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion =
      global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let particles = [];
    let rafId = null;

    const pointer = {
      active: false,
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      lastMoveTime: 0
    };

    const LINK_DIST = 135;
    const MOUSE_LINK_DIST = 165;

    function createParticle() {
      const angle = Math.random() * Math.PI * 2;
      const baseSpeed = 0.28 + Math.random() * 0.45;
      const radius = 1.6 + Math.random() * 1.9;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: radius,
        baseSpeed,
        angle,
        turnRate: (Math.random() - 0.5) * 0.01,
        vx: Math.cos(angle) * baseSpeed,
        vy: Math.sin(angle) * baseSpeed,
        boostX: 0,
        boostY: 0,
        phase: Math.random() * Math.PI * 2,
        tone: Math.random() < 0.65 ? '29, 99, 220' : '14, 165, 233'
      };
    }

    function resize() {
      width = global.innerWidth;
      height = global.innerHeight;
      dpr = Math.min(global.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = Math.max(42, Math.min(92, Math.round((width * height) / 14500)));
      if (particles.length === 0) {
        particles = Array.from({ length: targetCount }, createParticle);
      } else if (particles.length < targetCount) {
        while (particles.length < targetCount) particles.push(createParticle());
      } else if (particles.length > targetCount) {
        particles.length = targetCount;
      }

      if (reduceMotion) drawFrame();
    }

    function handlePointerMove(clientX, clientY) {
      const now = performance.now();
      if (pointer.active) {
        const dx = clientX - pointer.x;
        const dy = clientY - pointer.y;
        pointer.vx = Math.max(-24, Math.min(24, pointer.vx * 0.35 + dx * 0.65));
        pointer.vy = Math.max(-24, Math.min(24, pointer.vy * 0.35 + dy * 0.65));
      }
      pointer.x = clientX;
      pointer.y = clientY;
      pointer.active = true;
      pointer.lastMoveTime = now;
    }

    global.addEventListener('mousemove', (e) => handlePointerMove(e.clientX, e.clientY), { passive: true });
    global.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches[0]) {
        handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });
    global.addEventListener('mouseleave', () => {
      pointer.active = false;
      pointer.vx = 0;
      pointer.vy = 0;
    });

    function updatePhysics(now) {
      const mouseRecentlyMoved = pointer.active && (now - pointer.lastMoveTime) < 180;
      if (!mouseRecentlyMoved) {
        pointer.vx *= 0.88;
        pointer.vy *= 0.88;
      }

      const pointerSpeed = Math.hypot(pointer.vx, pointer.vy);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        // Organic omni-directional drift
        p.angle += p.turnRate + Math.sin(now * 0.0006 + p.phase) * 0.005;
        const targetVx = Math.cos(p.angle) * p.baseSpeed;
        const targetVy = Math.sin(p.angle) * p.baseSpeed;
        p.vx += (targetVx - p.vx) * 0.04;
        p.vy += (targetVy - p.vy) * 0.04;

        // Smooth fluid follow when moving cursor near particles
        if (pointer.active && pointerSpeed > 0.15) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < MOUSE_LINK_DIST) {
            const falloff = Math.pow(1 - dist / MOUSE_LINK_DIST, 1.5);
            p.boostX += pointer.vx * falloff * 0.085;
            p.boostY += pointer.vy * falloff * 0.085;
          }
        }

        p.boostX *= 0.92;
        p.boostY *= 0.92;

        const maxBoost = 4.2;
        const bMag = Math.hypot(p.boostX, p.boostY);
        if (bMag > maxBoost) {
          p.boostX = (p.boostX / bMag) * maxBoost;
          p.boostY = (p.boostY / bMag) * maxBoost;
        }

        p.x += p.vx + p.boostX;
        p.y += p.vy + p.boostY;

        // Seamless edge wrap
        const pad = 16;
        if (p.x < -pad) p.x = width + pad;
        else if (p.x > width + pad) p.x = -pad;
        if (p.y < -pad) p.y = height + pad;
        else if (p.y > height + pad) p.y = -pad;
      }
    }

    function drawFrame() {
      ctx.clearRect(0, 0, width, height);

      // Connecting lines between nearby particles
      ctx.lineWidth = 1;
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < LINK_DIST * LINK_DIST) {
            const alpha = (1 - Math.sqrt(distSq) / LINK_DIST) * 0.24;
            ctx.strokeStyle = `rgba(29, 99, 220, ${alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }

        // Delicate connecting lines toward the mouse cursor
        if (pointer.active) {
          const mdx = a.x - pointer.x;
          const mdy = a.y - pointer.y;
          const mDistSq = mdx * mdx + mdy * mdy;
          if (mDistSq < MOUSE_LINK_DIST * MOUSE_LINK_DIST) {
            const mAlpha = (1 - Math.sqrt(mDistSq) / MOUSE_LINK_DIST) * 0.34;
            ctx.strokeStyle = `rgba(29, 99, 220, ${mAlpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }
      }

      // Draw crisp particle nodes
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        ctx.fillStyle = `rgba(${p.tone}, 0.48)`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function loop(now) {
      if (!document.hidden) {
        updatePhysics(now);
        drawFrame();
      }
      rafId = global.requestAnimationFrame(loop);
    }

    global.GymApp = global.GymApp || {};
    global.GymApp._getOrbsSnapshot = () => particles.slice(0, 5).map((p) => ({ x: p.x, y: p.y }));

    resize();
    global.addEventListener('resize', resize);

    if (!reduceMotion) {
      rafId = global.requestAnimationFrame(loop);
    }

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !reduceMotion && !rafId) {
        rafId = global.requestAnimationFrame(loop);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initParticlesBackground);
  } else {
    initParticlesBackground();
  }
})(window);
