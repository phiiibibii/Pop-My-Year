import { fireworkImage } from './fireworks.js';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const wait = delay => new Promise(resolve => setTimeout(resolve, delay));

export async function playFirework(stage, effect) {
  const art = new Image();
  art.src = fireworkImage(effect);
  try { await art.decode(); } catch { return; }
  const bounds = stage.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;

  const canvas = document.createElement('canvas');
  canvas.className = 'burst-animation';
  canvas.setAttribute('aria-hidden', 'true');
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const width = bounds.width;
  const height = bounds.height;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const context = canvas.getContext('2d');
  if (!context) return;
  context.scale(canvas.width / width, canvas.height / height);
  stage.append(canvas);

  const cx = width / 2;
  const cy = height * 0.46;
  const radius = Math.min(width * 0.36, height * 0.46);
  const size = radius * 2;
  const particles = Array.from({ length: 28 }, (_, index) => {
    const angle = (index + (Math.random() - 0.5) * 0.6) * Math.PI * 2 / 28;
    return { angle, distance: radius * (0.52 + Math.random() * 0.65), size: 0.9 + Math.random() * 2, color: effect.colors[index % 3] };
  });

  function drawArt(scale, rotation, opacity) {
    context.save();
    context.globalAlpha = opacity;
    context.translate(cx, cy);
    context.rotate(rotation);
    context.scale(scale, scale);
    context.drawImage(art, -size / 2, -size / 2, size, size);
    context.restore();
  }

  try {
    if (reducedMotion.matches) {
      drawArt(0.95, 0, 1);
      await wait(230);
      return;
    }

    await new Promise(resolve => {
      const duration = 1120;
      const start = performance.now();
      function frame(time) {
        if (!stage.isConnected || !stage.getClientRects().length) return resolve();
        const elapsed = Math.max(0, time - start);
        const progress = Math.min(1, elapsed / duration);
        const burst = Math.max(0, (progress - 0.13) / 0.87);
        context.clearRect(0, 0, width, height);

        if (progress < 0.13) {
          const climb = progress / 0.13;
          context.strokeStyle = effect.colors[1];
          context.lineWidth = 2.5;
          context.lineCap = 'round';
          const y = height - (height - cy) * climb;
          context.beginPath();
          context.moveTo(cx, y + Math.min(18, height - y));
          context.lineTo(cx, y);
          context.stroke();
        } else {
          const expansion = 1 - Math.pow(1 - Math.min(1, burst * 2.6), 3);
          const opacity = Math.min(1, burst * 12) * Math.min(1, (1 - burst) * 3.8);
          const rotation = effect.turn * Math.PI / 180 * (expansion - 0.7);
          drawArt(0.11 + 0.97 * expansion + 0.08 * burst, rotation, opacity);
          context.globalAlpha = opacity * (1 - burst * 0.6);
          for (const spark of particles) {
            const distance = spark.distance * (0.18 + 0.94 * (1 - Math.pow(1 - burst, 2)));
            const x = cx + Math.cos(spark.angle) * distance;
            const y = cy + Math.sin(spark.angle) * distance + radius * 0.42 * burst * burst;
            context.fillStyle = spark.color;
            context.beginPath();
            context.arc(x, y, spark.size * (1 - 0.6 * burst), 0, 2 * Math.PI);
            context.fill();
          }
          context.globalAlpha = 1;
        }

        if (progress < 1) requestAnimationFrame(frame);
        else resolve();
      }
      requestAnimationFrame(frame);
    });
  } finally {
    canvas.remove();
  }
}
