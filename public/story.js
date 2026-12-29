import { drawBurst } from './animation.js';

const WIDTH = 1080, HEIGHT = 1920, DURATION = 8, FPS = 30;
const aqua = { id: 'blue-tide', turn: 10, colors: ['#7eccce', '#ddf3f0', '#f6eada'] };
const sand = { id: 'golden-hour', turn: 22, colors: ['#f6eada', '#7eccce', '#fff8ed'] };
let artPromise;
function loadArt() {
  return artPromise ??= (async () => {
    const art = new Image(); art.src = './assets/pocket-letter.png';
    await art.decode();
    await Promise.all([document.fonts.load('600 96px "DM Sans"'), document.fonts.load('italic 120px "Instrument Serif"')]);
    return art;
  })();
}

function round(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
}
function text(ctx, value, x, y, font, color = '#104d55', align = 'left') {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.fillText(value, x, y);
}
function fitText(ctx, value, maxWidth, start, family) {
  let size = start;
  while (size > 32) {
    ctx.font = family.replace('{size}', size);
    if (ctx.measureText(value).width <= maxWidth) break;
    size -= 2;
  }
  return family.replace('{size}', size);
}

export function drawStory(ctx, invitation, art, seconds) {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#eef8f7'; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  // Small paper details stay in the safe area for Stories and Reels.
  for (let i = 0; i < 36; i++) {
    ctx.fillStyle = '#104d550b';
    ctx.beginPath(); ctx.arc(50 + (i * 173) % 980, 130 + (i * 239) % 1650, 2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.drawImage(art, 100, 181, 68, 68);
  text(ctx, 'PopMyYear', 183, 230, '700 36px "DM Sans"');
  round(ctx, 817, 187, 160, 57, 28, '#ddf3f0');
  text(ctx, '20 / 27', 897, 226, '600 25px "DM Sans"', '#104d55', 'center');
  text(ctx, 'Meet me', 100, 408, '600 112px "DM Sans"');
  text(ctx, 'at midnight.', 100, 539, 'italic 144px "Instrument Serif"');
  round(ctx, 80, 623, 920, 868, [44, 44, 120, 44], '#104d55');
  text(ctx, 'LET THE GOOD WORDS FIND YOU', 540, 704, '600 24px "DM Sans"', '#ddf3f0', 'center');

  ctx.save();
  ctx.beginPath(); ctx.roundRect(80, 623, 920, 868, [44, 44, 120, 44]); ctx.clip();
  for (const [start, x, y, radius, effect] of [
    [0.4, 215, 870, 200, aqua], [1.5, 850, 1000, 220, sand],
    [3.3, 810, 810, 220, aqua], [5.0, 230, 1120, 200, sand], [6.1, 820, 1040, 190, aqua]
  ]) drawBurst(ctx, effect, (seconds - start) / 1.9, x, y, radius);
  ctx.restore();

  const bob = Math.sin(seconds / DURATION * Math.PI * 4) * 12;
  ctx.fillStyle = '#7eccce'; ctx.beginPath(); ctx.arc(540, 966 + bob, 211, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(540, 962 + bob); ctx.rotate(Math.sin(seconds / DURATION * Math.PI * 2) * 0.035);
  ctx.drawImage(art, -187, -187, 374, 374); ctx.restore();
  text(ctx, 'A NEW YEAR LETTER FOR', 540, 1250, '600 25px "DM Sans"', '#bce9e6', 'center');
  text(ctx, invitation.name, 540, 1368, fitText(ctx, invitation.name, 780, 112, 'italic {size}px "Instrument Serif"'), '#eef8f7', 'center');
  text(ctx, 'SEALED UNTIL JANUARY 01 · 00:00', 540, 1438, '500 23px "DM Sans"', '#bce9e6', 'center');

  round(ctx, 255, 1570, 570, 104, 52, '#f6eada');
  text(ctx, 'Your link sticker goes here ↗', 540, 1635, '500 29px "DM Sans"', '#104d55', 'center');
  text(ctx, 'A new year, in their words.', 540, 1752, '400 30px "DM Sans"', '#405f65', 'center');
}

export async function createStoryVideo(invitation, { onProgress = () => {}, signal } = {}) {
  const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, Quality, canEncodeVideo } = await import('./vendor/story-encoder.js');
  const quality = new Quality({ bitrate: 5_000_000 });
  if (!await canEncodeVideo('avc', { width: WIDTH, height: HEIGHT, quality })) {
    throw new Error('MP4 export needs a browser with H.264 video encoding. Try the latest Chrome, Edge, or Safari.');
  }
  const art = await loadArt();
  const canvas = document.createElement('canvas'); canvas.width = WIDTH; canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Your browser could not create the video canvas.');
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new CanvasSource(canvas, { codec: 'avc', quality, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: FPS });
  try {
    await output.start();
    for (let frame = 0; frame < DURATION * FPS; frame++) {
      signal?.throwIfAborted();
      drawStory(ctx, invitation, art, frame / FPS);
      await source.add(frame / FPS, 1 / FPS);
      if (frame % 6 === 0) {
        onProgress(Math.round(frame / (DURATION * FPS) * 100));
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    source.close();
    await output.finalize();
    onProgress(100);
    return new Blob([target.buffer], { type: 'video/mp4' });
  } catch (error) {
    await output.cancel();
    throw error;
  }
}

export async function openStoryStudio(invitation) {
  const dialog = document.getElementById('story-studio');
  if (dialog.open) return;
  const art = await loadArt();
  const canvas = document.getElementById('story-canvas');
  canvas.width = 540; canvas.height = 960;
  const ctx = canvas.getContext('2d');
  const exportButton = document.getElementById('story-export');
  const progress = document.getElementById('story-progress');
  const status = document.getElementById('story-status');
  const download = document.getElementById('story-download');
  const share = document.getElementById('story-share');
  const result = document.getElementById('story-result');
  const controller = new AbortController();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf, url, videoFile;
  status.textContent = 'Preview your invitation. Add a link sticker when you post.';
  exportButton.disabled = false; exportButton.hidden = false;
  progress.hidden = true; download.hidden = true; share.hidden = true; result.hidden = true;
  canvas.hidden = false;
  dialog.showModal();
  const start = performance.now();
  function frame(now) {
    ctx.save(); ctx.scale(0.5, 0.5);
    drawStory(ctx, invitation, art, reduced ? 2.2 : (now - start) / 1000 % DURATION);
    ctx.restore();
    if (!reduced) raf = requestAnimationFrame(frame);
  }
  frame(start);
  dialog.addEventListener('close', () => {
    controller.abort(); cancelAnimationFrame(raf);
    result.pause(); result.removeAttribute('src'); result.load();
    if (url) URL.revokeObjectURL(url);
  }, { once: true });
  dialog.querySelector('[data-close-story]').onclick = () => dialog.close();
  exportButton.onclick = async () => {
    exportButton.disabled = true; progress.hidden = false; progress.value = 0;
    status.textContent = 'Making your video… Keep this page open.';
    try {
      const blob = await createStoryVideo(invitation, { signal: controller.signal, onProgress: percent => {
        progress.value = percent; status.textContent = 'Making your video… ' + percent + '%';
      } });
      controller.signal.throwIfAborted();
      videoFile = new File([blob], 'pop-my-year-story.mp4', { type: 'video/mp4' });
      url = URL.createObjectURL(blob);
      download.href = url; download.download = videoFile.name; download.hidden = false;
      exportButton.hidden = true; progress.hidden = true;
      cancelAnimationFrame(raf); canvas.hidden = true;
      result.src = url; result.hidden = false; result.play().catch(() => {});
      share.hidden = !navigator.canShare?.({ files: [videoFile] });
      status.textContent = 'Ready! Download your MP4, then add your invitation link as a link sticker.';
    } catch (error) {
      if (!controller.signal.aborted) {
        status.textContent = error.message; exportButton.disabled = false; progress.hidden = true;
      }
    }
  };
  share.onclick = async () => {
    try { await navigator.share({ files: [videoFile], title: 'PopMyYear' }); }
    catch (error) { if (error.name !== 'AbortError') status.textContent = 'Use Download MP4 to save your video instead.'; }
  };
}
