/* ==========================================================================
   Gym Fernando — Interactive Floating Bokeh Orbs Background
   Delicate translucent light-blue glass orbs that drift smoothly in all
   directions when idle and flow organically with cursor movement.
   ========================================================================== */

(function (global) {
  'use strict';

  function initOrbsBackground() {
    const canvas = document.getElementById('bg-orbs-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduceMotion =
      global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let orbs = [];
    let rafId = null;

    const pointer = {
      active: false,
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      lastMoveTime: 0
    };

    const PALETTE = [
      { mid: 'rgba(59, 130, 246, 0.30)', edge: 'rgba(29, 99, 220, 0.08)', rim: 'rgba(255, 255, 255, 0.72)' },
      { mid: 'rgba(14, 165, 233, 0.28)', edge: 'rgba(2, 132, 199, 0.07)', rim: 'rgba(255, 255, 255, 0.68)' },
      { mid: 'rgba(96, 165, 250, 0.34)', edge: 'rgba(59, 130, 246, 0.08)', rim: 'rgba(255, 255, 255, 0.80)' }
    ];

    function createOrb(randomPos) {
      const r = 4 + Math.random() * 8.5; // Small, delicate orbs (4px - 12.5px)
      const angle = Math.random() * Math.PI * 2;
      const baseSpeed = 0.32 + Math.random() * 0.52;
      const tone = PALETTE[Math.floor(Math.random() * PALETTE.length)];

      return {
        x: randomPos ? Math.random() * width : width * 0.5,
        y: randomPos ? Math.random() * height : height * 0.5,
        r,
        baseSpeed,
        angle,
        turnRate: (Math.random() - 0.5) * 0.014,
        vx: Math.cos(angle) * baseSpeed,
        vy: Math.sin(angle) * baseSpeed,
        boostX: 0,
        boostY: 0,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.72 + Math.random() * 0.28,
        tone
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

      // Adaptive orb count based on viewport area
      const targetCount = Math.max(40, Math.min(88, Math.round((width * height) / 15500)));
      if (orbs.length === 0) {
        orbs = Array.from({ length: targetCount }, () => createOrb(true));
      } else if (orbs.length < targetCount) {
        while (orbs.length < targetCount) orbs.push(createOrb(true));
      } else if (orbs.length > targetCount) {
        orbs.length = targetCount;
      }

      if (reduceMotion) drawFrame();
    }

    function handlePointerMove(clientX, clientY) {
      const now = performance.now();
      if (pointer.active) {
        const dx = clientX - pointer.x;
        const dy = clientY - pointer.y;
        // Smooth capped cursor velocity for fluid current push
        pointer.vx = Math.max(-28, Math.min(28, pointer.vx * 0.35 + dx * 0.65));
        pointer.vy = Math.max(-28, Math.min(28, pointer.vy * 0.35 + dy * 0.65));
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

      const influenceRadius = 185;
      const pointerSpeed = Math.hypot(pointer.vx, pointer.vy);

      for (let i = 0; i < orbs.length; i++) {
        const o = orbs[i];

        // Gentle omni-directional wander so orbs drift freely in all directions when idle
        o.angle += o.turnRate + Math.sin(now * 0.0007 + o.phase) * 0.006;
        const targetVx = Math.cos(o.angle) * o.baseSpeed;
        const targetVy = Math.sin(o.angle) * o.baseSpeed;
        o.vx += (targetVx - o.vx) * 0.04;
        o.vy += (targetVy - o.vy) * 0.04;

        // Cursor fluid current: orbs near the cursor glide with the cursor's movement
        if (pointer.active && pointerSpeed > 0.15) {
          const dx = o.x - pointer.x;
          const dy = o.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < influenceRadius) {
            const falloff = Math.pow(1 - dist / influenceRadius, 1.6);
            // Follow cursor direction (fluid wake) + subtle gentle spread if directly under cursor
            o.boostX += pointer.vx * falloff * 0.11;
            o.boostY += pointer.vy * falloff * 0.11;
            if (dist > 1 && dist < 48) {
              o.boostX += (dx / dist) * falloff * 0.35;
              o.boostY += (dy / dist) * falloff * 0.35;
            }
          }
        }

        // Smooth damping back to calm autonomous motion
        o.boostX *= 0.93;
        o.boostY *= 0.93;

        // Cap max boost speed for elegance
        const maxBoost = 5.5;
        const bMag = Math.hypot(o.boostX, o.boostY);
        if (bMag > maxBoost) {
          o.boostX = (o.boostX / bMag) * maxBoost;
          o.boostY = (o.boostY / bMag) * maxBoost;
        }

        o.x += o.vx + o.boostX;
        o.y += o.vy + o.boostY;

        // Seamless wrap-around across all 4 screen edges
        const pad = o.r + 12;
        if (o.x < -pad) o.x = width + pad;
        else if (o.x > width + pad) o.x = -pad;
        if (o.y < -pad) o.y = height + pad;
        else if (o.y > height + pad) o.y = -pad;
      }
    }

    function drawFrame() {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < orbs.length; i++) {
        const o = orbs[i];
        const gx = o.x - o.r * 0.32;
        const gy = o.y - o.r * 0.32;
        const grad = ctx.createRadialGradient(gx, gy, o.r * 0.08, o.x, o.y, o.r);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
        grad.addColorStop(0.55, o.tone.mid);
        grad.addColorStop(1, o.tone.edge);

        ctx.save();
        ctx.globalAlpha = o.alpha;
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.lineWidth = 0.85;
        ctx.strokeStyle = o.tone.rim;
        ctx.stroke();
        ctx.restore();
      }
    }

    function loop(now) {
      if (!document.hidden) {
        updatePhysics(now);
        drawFrame();
      }
      rafId = global.requestAnimationFrame(loop);
    }

    // Expose tiny debug hook for automated motion tests
    global.GymApp = global.GymApp || {};
    global.GymApp._getOrbsSnapshot = () => orbs.slice(0, 5).map((o) => ({ x: o.x, y: o.y }));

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
    document.addEventListener('DOMContentLoaded', initOrbsBackground);
  } else {
    initOrbsBackground();
  }
})(window);
