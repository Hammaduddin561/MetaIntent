/**
 * Interactive particle shatter for the FULL MetaIntent logo.
 * Hover = local repulsion · Click = burst · then reform.
 * Starts only when the canvas is near the viewport (live-site perf).
 */
(function () {
  const canvas = document.getElementById('logoShatter');
  if (!canvas) return;

  const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
  const reduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = window.matchMedia && window.matchMedia('(max-width: 900px)').matches;

  const SIZE = mobile ? 384 : 512;
  canvas.width = SIZE;
  canvas.height = SIZE;

  const GRID = reduced ? 14 : mobile ? 18 : 26;

  /** @type {Particle[]} */
  let particles = [];
  let logoImg = null;
  let raf = 0;
  let mode = 'idle'; // idle | hover | burst | reform
  let pointer = { x: SIZE / 2, y: SIZE / 2, inside: false };
  let burstT = 0;
  let time = 0;

  class Particle {
    constructor(sx, sy, sw, sh, bitmap) {
      this.ox = sx + sw / 2;
      this.oy = sy + sh / 2;
      this.x = this.ox;
      this.y = this.oy;
      this.vx = 0;
      this.vy = 0;
      this.rot = 0;
      this.vr = 0;
      this.w = sw;
      this.h = sh;
      this.bitmap = bitmap;
      this.alpha = 1;
    }

    resetMotion() {
      this.vx = 0;
      this.vy = 0;
      this.vr = 0;
      this.rot = 0;
      this.alpha = 1;
    }
  }

  function buildParticles() {
    particles = [];
    const cell = Math.ceil(SIZE / GRID);

    const tmp = document.createElement('canvas');
    tmp.width = cell;
    tmp.height = cell;
    const tctx = tmp.getContext('2d');

    for (let row = 0; row < GRID; row++) {
      for (let col = 0; col < GRID; col++) {
        const sx = col * cell;
        const sy = row * cell;
        const sw = Math.min(cell, SIZE - sx);
        const sh = Math.min(cell, SIZE - sy);
        if (sw <= 0 || sh <= 0) continue;

        tctx.clearRect(0, 0, cell, cell);
        tctx.drawImage(logoImg, sx, sy, sw, sh, 0, 0, sw, sh);
        const data = tctx.getImageData(0, 0, sw, sh).data;
        let visible = 0;
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] > 18) visible++;
        }
        // skip empty transparent tiles
        if (visible < sw * sh * 0.04) continue;

        const bmp = document.createElement('canvas');
        bmp.width = sw;
        bmp.height = sh;
        bmp.getContext('2d').drawImage(tmp, 0, 0, sw, sh, 0, 0, sw, sh);
        particles.push(new Particle(sx, sy, sw, sh, bmp));
      }
    }

    window.__logoShatter = {
      particleCount: particles.length,
      mode: () => mode,
      burst: () => burst(1.15),
    };
  }

  function burst(strength) {
    mode = 'burst';
    burstT = 0;
    const cx = SIZE / 2;
    const cy = SIZE / 2;
    for (const p of particles) {
      const dx = p.ox - cx;
      const dy = p.oy - cy;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const radial = (0.8 + Math.random() * 2.4) * strength;
      const scatter = (Math.random() - 0.5) * 1.6 * strength;
      const a = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.5;
      p.vx = Math.cos(a) * radial + Math.cos(a + Math.PI / 2) * scatter;
      p.vy = Math.sin(a) * radial + Math.sin(a + Math.PI / 2) * scatter - Math.random() * 0.8;
      // farther pieces fly a bit more
      p.vx *= 0.7 + (dist / SIZE) * 1.4;
      p.vy *= 0.7 + (dist / SIZE) * 1.4;
      p.vr = (Math.random() - 0.5) * 0.4 * strength;
    }
  }

  function reform() {
    mode = 'reform';
  }

  function step(dt) {
    time += dt;
    burstT += dt;

    for (const p of particles) {
      if (mode === 'idle') {
        if (reduced) {
          p.x = p.ox;
          p.y = p.oy;
          p.rot = 0;
        } else {
          const ph = time * 0.0018 + p.ox * 0.015 + p.oy * 0.012;
          p.x = p.ox + Math.sin(ph) * 0.9;
          p.y = p.oy + Math.cos(ph * 1.05) * 0.9;
          p.rot = Math.sin(ph) * 0.025;
        }
        p.alpha = 1;
        continue;
      }

      if (mode === 'hover' && pointer.inside && !reduced) {
        const dx = p.x - pointer.x;
        const dy = p.y - pointer.y;
        const d2 = dx * dx + dy * dy;
        const radius = 110;
        if (d2 < radius * radius && d2 > 1) {
          const d = Math.sqrt(d2);
          const f = ((radius - d) / radius) * 2.2;
          p.vx += (dx / d) * f;
          p.vy += (dy / d) * f;
        }
        p.vx += (p.ox - p.x) * 0.05;
        p.vy += (p.oy - p.y) * 0.05;
        p.vx *= 0.8;
        p.vy *= 0.8;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vx * 0.012;
        p.rot *= 0.88;
        continue;
      }

      if (mode === 'burst') {
        p.vy += 0.1;
        p.vx *= 0.988;
        p.vy *= 0.988;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        if (burstT > 2000) reform();
        continue;
      }

      if (mode === 'reform') {
        p.vx += (p.ox - p.x) * 0.11;
        p.vy += (p.oy - p.y) * 0.11;
        p.vx *= 0.76;
        p.vy *= 0.76;
        p.vr *= 0.8;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        p.rot *= 0.85;
        if (
          Math.abs(p.ox - p.x) < 0.45 &&
          Math.abs(p.oy - p.y) < 0.45 &&
          Math.abs(p.rot) < 0.02
        ) {
          p.x = p.ox;
          p.y = p.oy;
          p.rot = 0;
          p.resetMotion();
        }
      }
    }

    if (mode === 'reform') {
      const done = particles.every(
        (p) => Math.abs(p.x - p.ox) < 0.5 && Math.abs(p.y - p.oy) < 0.5
      );
      if (done) mode = pointer.inside ? 'hover' : 'idle';
    }
  }

  function draw() {
    ctx.clearRect(0, 0, SIZE, SIZE);
    for (const p of particles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = p.alpha;
      ctx.drawImage(p.bitmap, -p.w / 2, -p.h / 2);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(32, now - last);
    last = now;
    step(dt);
    draw();
    raf = requestAnimationFrame(loop);
  }

  function pointerPos(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = SIZE / rect.width;
    const scaleY = SIZE / rect.height;
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  }

  function onMove(e) {
    const pos = pointerPos(e);
    pointer.x = pos.x;
    pointer.y = pos.y;
    pointer.inside = true;
    if (mode === 'burst' || mode === 'reform') return;
    mode = 'hover';
  }

  function onLeave() {
    pointer.inside = false;
    if (mode === 'hover') reform();
  }

  function onDown(e) {
    e.preventDefault();
    const pos = pointerPos(e);
    pointer.x = pos.x;
    pointer.y = pos.y;
    burst(reduced ? 0.55 : 1.2);
  }

  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerenter', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);
  canvas.style.touchAction = 'manipulation';
  canvas.style.cursor = 'pointer';

  function start() {
    if (logoImg) return;
    logoImg = new Image();
    logoImg.decoding = 'async';
    logoImg.onload = () => {
      buildParticles();
      draw();
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
    };
    logoImg.src = 'assets/logo.png?v=12';
  }

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          start();
          io.disconnect();
        }
      },
      { rootMargin: '80px' }
    );
    io.observe(canvas);
  } else {
    start();
  }
})();
