const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const fullTurn = Math.PI * 2;
const ignition = 0.13;

function dot(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, fullTurn);
  ctx.fill();
}

function sparkle(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.moveTo(x, y - radius);
  ctx.quadraticCurveTo(x + radius * 0.18, y - radius * 0.15, x + radius, y);
  ctx.quadraticCurveTo(x + radius * 0.18, y + radius * 0.15, x, y + radius);
  ctx.quadraticCurveTo(x - radius * 0.18, y + radius * 0.15, x - radius, y);
  ctx.quadraticCurveTo(x - radius * 0.18, y - radius * 0.15, x, y - radius);
  ctx.fill();
}

// Shared by hover previews and the frame-by-frame MP4 export.
export function drawBurst(ctx, effect, progress, x, y, radius) {
  if (progress < 0 || progress > 1) return;
  ctx.save();
  if (progress < ignition) {
    const height = y + radius * (1 - progress / ignition);
    ctx.lineCap = 'round';
    ctx.strokeStyle = effect.colors[1];
    ctx.lineWidth = radius * 0.028;
    ctx.beginPath();
    ctx.moveTo(x, height + radius * 0.14);
    ctx.lineTo(x, height);
    ctx.stroke();
    ctx.fillStyle = '#fff8e9';
    dot(ctx, x, height, radius * 0.03);
    ctx.restore();
    return;
  }

  const phase = (progress - ignition) / (1 - ignition);
  const size = radius * (1 - (1 - phase) ** 5);
  if (size <= 0) {
    ctx.restore();
    return;
  }
  const fade = Math.min(1, phase * 16, (1 - phase) / 0.34);
  const turn = (effect.turn ?? 0) * 0.01;
  const sweep = Math.sign(turn || 1) * 0.32;
  const drift = radius * 0.12 * phase ** 2;
  ctx.translate(x, y + drift);
  ctx.globalAlpha = fade;

  for (let ray = 0; ray < 18; ray++) {
    const outer = ray % 2 === 0;
    const reach = size * ((outer ? 0.92 : 0.56) + Math.sin(ray * 4.13) * 0.09);
    const halfWidth = size * (outer ? 0.063 : 0.039);
    const tip = reach * sweep;
    const start = reach * 0.12;
    const bend = tip * 0.36;
    ctx.save();
    ctx.rotate(ray * fullTurn / 18 + turn);
    ctx.fillStyle = effect.colors[ray % effect.colors.length];
    ctx.beginPath();
    ctx.moveTo(start, 0);
    ctx.bezierCurveTo(reach * 0.32, -halfWidth * 0.15, reach * 0.68, bend - halfWidth, reach, tip - halfWidth);
    ctx.quadraticCurveTo(reach + halfWidth * 1.55, tip, reach, tip + halfWidth);
    ctx.bezierCurveTo(reach * 0.68, bend + halfWidth, reach * 0.32, halfWidth * 0.15, start, 0);
    ctx.fill();
    ctx.restore();
  }

  for (let spark = 0; spark < 12; spark++) {
    const angle = (spark + 0.42) * fullTurn / 12 + turn;
    const distance = size * (0.94 + Math.sin(spark * 6.7) * 0.14);
    const left = Math.cos(angle) * distance;
    const top = Math.sin(angle) * distance;
    ctx.fillStyle = effect.colors[(spark + 1) % effect.colors.length];
    if (spark % 3 === 0) sparkle(ctx, left, top, size * 0.081);
    else dot(ctx, left, top, size * 0.022);
  }

  ctx.globalAlpha = Math.max(0, 1 - phase * 4);
  ctx.fillStyle = '#fff8e9';
  sparkle(ctx, 0, 0, size * 0.19);
  ctx.restore();
}

export function drawArtworkBurst(ctx, image, effect, progress, x, y, radius) {
  if (progress < 0 || progress > 1) return;
  if (progress < ignition) {
    drawBurst(ctx, effect, progress, x, y, radius);
    return;
  }

  const phase = (progress - ignition) / (1 - ignition);
  const bloom = 1 - (1 - phase) ** 6;
  const diameter = radius * 2.5 * bloom;
  const opacity = Math.min(1, phase * 22, (1 - phase) / 0.35);
  ctx.save();
  ctx.translate(x, y);

  ctx.globalAlpha = opacity * 0.72;
  for (let index = 0; index < 8; index++) {
    const angle = (index + 0.3) * fullTurn / 8;
    const distance = radius * (0.8 + phase * 0.4) * bloom;
    ctx.fillStyle = effect.colors[index % effect.colors.length];
    const sparkX = Math.cos(angle) * distance;
    const sparkY = Math.sin(angle) * distance;
    if (index % 2 === 0) sparkle(ctx, sparkX, sparkY, radius * bloom * 0.048);
    else dot(ctx, sparkX, sparkY, radius * bloom * 0.016);
  }

  ctx.globalAlpha = opacity;
  ctx.rotate(-0.14 * (1 - bloom));
  ctx.drawImage(image, -diameter / 2, -diameter / 2, diameter, diameter);
  ctx.restore();
}

export async function playFirework(stage, effect, { signal, originY = 0.44, artwork } = {}) {
  let sprite;
  if (artwork && !signal?.aborted) {
    const image = new Image();
    image.src = artwork;
    sprite = await image.decode().then(() => image, () => undefined);
  }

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
        const progress = reducedMotion.matches ? 0.38 : p;
        const x = bounds.width / 2;
        const y = bounds.height * originY;
        ctx.clearRect(0, 0, bounds.width, bounds.height);
        if (sprite) drawArtworkBurst(ctx, sprite, effect, progress, x, y, radius);
        else drawBurst(ctx, effect, progress, x, y, radius);
        if (p < 1) raf = requestAnimationFrame(frame); else finish();
      }
      raf = requestAnimationFrame(frame);
    });
  } finally { canvas.remove(); }
}
