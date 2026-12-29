const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Shared by hover previews and the frame-by-frame MP4 export.
export function drawBurst(ctx, effect, progress, x, y, radius) {
  if (progress < 0 || progress > 1) return;
  const p = Math.max(0, (progress - 0.13) / 0.87);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  if (progress < 0.13) {
    const lift = progress / 0.13;
    ctx.strokeStyle = effect.colors[1];
    ctx.lineWidth = radius * 0.012;
    ctx.beginPath();
    ctx.moveTo(x, y + radius * (1 - lift) + 18);
    ctx.lineTo(x, y + radius * (1 - lift));
    ctx.stroke();
  } else {
    const expansion = 1 - Math.pow(1 - p, 3);
    const fade = Math.min(1, p * 14) * Math.pow(1 - p, 0.65);
    const ring = effect.id === 'blue-tide' || effect.id === 'violet-bloom';
    const willow = effect.id === 'golden-hour';
    const count = ring ? 84 : 66;
    for (let i = 0; i < count; i++) {
      const angle = i * Math.PI * 2 / count + (effect.turn || 0) * 0.01;
      const reach = radius * (0.65 + (Math.sin(i * 7.13) + 1) * 0.175);
      const layer = ring ? (i % 2 ? 1 : 0.61) : 0.7 + (i % 4) * 0.1;
      const distance = reach * expansion * layer;
      const fall = radius * (willow ? 0.85 : 0.3) * p * p;
      const px = x + Math.cos(angle) * distance;
      const py = y + Math.sin(angle) * distance + fall;
      ctx.globalAlpha = fade * (0.7 + 0.3 * Math.sin(i + p * 26) ** 2);
      ctx.strokeStyle = effect.colors[i % effect.colors.length];
      ctx.lineWidth = radius * (i % 3 === 0 ? 0.013 : 0.006);
      const tail = Math.max(0, distance - radius * (0.07 + (1 - p) * 0.11));
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * tail, y + Math.sin(angle) * tail + fall * 0.84);
      ctx.quadraticCurveTo(px, py - (willow ? radius * p * 0.12 : 0), px, py);
      ctx.stroke();
      ctx.fillStyle = i % 5 === 0 ? '#fff8e7' : effect.colors[i % effect.colors.length];
      ctx.beginPath();
      ctx.arc(px, py, radius * (i % 4 === 0 ? 0.012 : 0.006), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = Math.max(0, 0.7 - p * 4);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x, y, radius * 0.08, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

export async function playFirework(stage, effect, { signal } = {}) {
  const bounds = stage.getBoundingClientRect();
  if (!bounds.width || !bounds.height || signal?.aborted) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'burst-animation';
  canvas.setAttribute('aria-hidden', 'true');
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(bounds.width * dpr);
  canvas.height = Math.round(bounds.height * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);
  stage.append(canvas);
  const radius = Math.min(bounds.width * 0.43, bounds.height * 0.42);
  try {
    await new Promise(resolve => {
      let raf;
      const finish = () => { cancelAnimationFrame(raf); signal?.removeEventListener('abort', finish); resolve(); };
      signal?.addEventListener('abort', finish, { once: true });
      const start = performance.now();
      function frame(time) {
        if (signal?.aborted || !stage.isConnected || !stage.getClientRects().length) return finish();
        const p = Math.min(1, (time - start) / (reducedMotion.matches ? 300 : 1900));
        ctx.clearRect(0, 0, bounds.width, bounds.height);
        drawBurst(ctx, effect, reducedMotion.matches ? 0.38 : p, bounds.width / 2, bounds.height * 0.44, radius);
        if (p < 1) raf = requestAnimationFrame(frame); else finish();
      }
      raf = requestAnimationFrame(frame);
    });
  } finally { canvas.remove(); }
}
