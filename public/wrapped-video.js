import { drawArtworkBurst } from './animation.js';
import { fireworks } from './fireworks.js';
import { encodeStoryVideo, STORY_WIDTH as WIDTH, STORY_HEIGHT as HEIGHT } from './story-video.js';

const effects = new Map(fireworks.map(effect => [effect.id, effect]));
const POP_SECONDS = 1.12;
const BURST_SECONDS = 0.66;
const ENVELOPE_START = 0.49;
const CLIP_SECONDS = 55;
const GREETING_FONT = 'italic 700 150px "Lobster Two", Georgia, serif';
const NAME_FONT = '400 48px "Courier Prime", "Courier New", monospace';

async function loadImage(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

function makeClips(fireworkIds) {
  const clips = [];
  let scenes = [];
  let duration = 0;
  function append(scene) {
    if (duration + scene.duration > CLIP_SECONDS) {
      clips.push({ scenes, duration });
      scenes = [];
      duration = 0;
    }
    scenes.push({ ...scene, start: duration });
    duration += scene.duration;
  }

  fireworkIds.forEach((firework, index) => append({ firework, index, duration: POP_SECONDS }));
  append({ finale: true, duration: 2.8 });
  clips.push({ scenes, duration });
  return clips;
}

function label(ctx, value, x, y, font, color, width) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.fillText(value, x, y, width);
}

function drawEnvelope(ctx, index, seconds) {
  const entry = Math.min(1, seconds / 0.27);
  const exit = Math.min(1, Math.max(0, (seconds - 0.42) / (POP_SECONDS - ENVELOPE_START - 0.42)));
  const settle = 1 - (1 - entry) ** 3;
  const scale = (0.3 + settle * 0.7 + Math.sin(entry * Math.PI) * 0.12) * (1 - exit * 0.18);
  const direction = index % 2 ? 1 : -1;
  ctx.save();
  ctx.translate(WIDTH / 2, 960 + (1 - settle) * 135 - exit * 110);
  ctx.scale(scale, scale);
  ctx.rotate(direction * (0.09 + (1 - settle) * 0.19));
  ctx.globalAlpha = Math.min(1, entry * 4) * (1 - exit);
  ctx.beginPath();
  ctx.roundRect(-315, -201, 630, 402, 32);
  ctx.fillStyle = '#f5e4c5';
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = '#d0b38c';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-315, 201);
  ctx.lineTo(0, -32);
  ctx.lineTo(315, 201);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-323, -191);
  ctx.lineTo(-27, 46);
  ctx.quadraticCurveTo(0, 68, 27, 46);
  ctx.lineTo(323, -191);
  ctx.lineTo(323, -210);
  ctx.lineTo(-323, -210);
  ctx.closePath();
  ctx.fillStyle = '#fff3d8';
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 51, 42, 0, Math.PI * 2);
  ctx.fillStyle = '#357978';
  ctx.fill();
  label(ctx, '✦', 0, 70, '54px Georgia, serif', '#fff1cc', 60);
  ctx.restore();
}

function drawGreeting(ctx, name, elapsed) {
  const entry = Math.max(0, Math.min(1, (elapsed - 0.38) / 0.5));
  if (!entry) return;
  const scale = 0.55 + 0.45 * (1 - (1 - entry) ** 3);
  const width = 738;
  const height = 666;

  ctx.save();
  ctx.globalAlpha = entry;
  ctx.translate(WIDTH / 2, HEIGHT / 2);
  ctx.scale(scale, scale);
  ctx.rotate(-0.025);

  let x = -width / 2;
  let y = -height / 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (const [stepX, stepY, steps] of [
    [width / 22, 0, 22], [0, height / 20, 20], [-width / 22, 0, 22], [0, -height / 20, 20]
  ]) {
    for (let step = 0; step < steps; step++) {
      ctx.quadraticCurveTo(x + stepX / 2 + stepY * 0.66, y + stepY / 2 - stepX * 0.66, x + stepX, y + stepY);
      x += stepX;
      y += stepY;
    }
  }
  ctx.closePath();
  ctx.fillStyle = '#effffd';
  ctx.shadowColor = '#03142e96';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 10;
  ctx.fill();
  ctx.shadowColor = 'transparent';

  ctx.beginPath();
  ctx.roundRect(-width / 2 + 28, -height / 2 + 28, width - 56, height - 56, 18);
  ctx.strokeStyle = '#acd5de';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  label(ctx, '✦', 0, -187, '70px Georgia, serif', '#377e87', 100);
  label(ctx, 'Happy', 0, -46, GREETING_FONT, '#104d55', 620);
  label(ctx, 'New Year', 0, 108, GREETING_FONT, '#104d55', 620);
  label(ctx, `${name}!`, 0, 223, NAME_FONT, '#31646a', 570);
  ctx.restore();
}

function drawFrame(ctx, plan, clip, seconds) {
  const { sky, sprites, name } = plan;
  ctx.drawImage(sky, 0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = '#07162d3d';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const scene = clip.scenes.findLast(item => seconds >= item.start);
  const elapsed = seconds - scene.start;
  if (scene.finale) {
    for (const [id, offset, x, y] of [
      ['golden-hour', 0.05, 244, 590],
      ['golden-hour', 0.52, 836, 1330]
    ]) {
      drawArtworkBurst(ctx, sprites.get(id), effects.get(id), (elapsed - offset) / 1.65, x, y, 190);
    }
    drawGreeting(ctx, name, elapsed);
  } else {
    const effect = effects.get(scene.firework);
    if (elapsed < BURST_SECONDS) {
      drawArtworkBurst(ctx, sprites.get(effect.id), effect, elapsed / BURST_SECONDS, WIDTH / 2, 960, 360);
    }
    if (elapsed >= ENVELOPE_START) drawEnvelope(ctx, scene.index, elapsed - ENVELOPE_START);
  }
}

export async function prepareWrappedVideo({ name, fireworkIds }, fireworkImage) {
  await Promise.all([
    document.fonts.load(GREETING_FONT),
    document.fonts.load(NAME_FONT)
  ]);
  const clips = makeClips(fireworkIds);
  const ids = new Set(['golden-hour', ...fireworkIds]);
  const [sky, art] = await Promise.all([
    loadImage('./assets/night-sky-mobile-hd-still.png'),
    Promise.all([...ids].map(async id => [id, await loadImage(fireworkImage(effects.get(id)))]))
  ]);
  const plan = { sky, sprites: new Map(art), name };
  return {
    durations: clips.map(clip => clip.duration),
    createVideo(index, options) {
      const clip = clips[index];
      return encodeStoryVideo(clip.duration, (ctx, seconds) => drawFrame(ctx, plan, clip, seconds), options);
    }
  };
}

export function openWrappedStudio(inbox, fireworkImage) {
  const dialog = document.getElementById('letter-wrapped');
  if (dialog.open) return;
  const get = id => dialog.querySelector(`#wrapped-${id}`);
  const video = get('video');
  const status = get('progress');
  const meter = get('meter');
  const download = get('download');
  const share = get('share');
  const parts = get('parts');
  const actions = get('actions');
  const controller = new AbortController();
  let url;
  let file;
  let plan;

  function resetResult() {
    video.pause();
    video.removeAttribute('src');
    video.load();
    if (url) URL.revokeObjectURL(url);
    url = undefined;
    video.hidden = true;
    actions.hidden = true;
  }

  async function exportPart() {
    resetResult();
    parts.disabled = true;
    meter.hidden = false;
    meter.value = 0;
    status.textContent = 'Making your Story video…';
    try {
      const index = Number(parts.value || 0);
      const blob = await plan.createVideo(index, {
        signal: controller.signal,
        onProgress(percent) {
          if (!controller.signal.aborted) meter.value = percent;
        }
      });
      controller.signal.throwIfAborted();
      const suffix = plan.durations.length > 1 ? `-part-${index + 1}` : '';
      file = new File([blob], `pop-my-year-letter-wrapped${suffix}.mp4`, { type: 'video/mp4' });
      url = URL.createObjectURL(file);
      download.href = url;
      download.download = file.name;
      share.hidden = !navigator.canShare?.({ files: [file] });
      actions.hidden = false;
      video.src = url;
      video.hidden = false;
      status.textContent = 'Your Story video is ready.';
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.message;
    } finally {
      if (!controller.signal.aborted) {
        parts.disabled = false;
        meter.hidden = true;
      }
    }
  }

  resetResult();
  parts.replaceChildren();
  parts.closest('label').hidden = true;
  meter.hidden = true;
  status.textContent = 'Preparing your letters…';
  get('close').onclick = () => dialog.close();
  parts.onchange = exportPart;
  share.onclick = async () => {
    try { await navigator.share({ files: [file], title: 'Letter Wrapped' }); }
    catch (error) {
      if (error.name !== 'AbortError') status.textContent = 'Use Download MP4 to save your video.';
    }
  };
  dialog.addEventListener('close', () => {
    controller.abort();
    resetResult();
  }, { once: true });

  dialog.showModal();
  void (async () => {
    try {
      plan = await prepareWrappedVideo(inbox, fireworkImage);
      controller.signal.throwIfAborted();
      parts.append(...plan.durations.map((duration, index) =>
        new Option(`Part ${index + 1} of ${plan.durations.length} · ${Math.round(duration)}s`, index)
      ));
      parts.closest('label').hidden = plan.durations.length === 1;
      await exportPart();
    } catch (error) {
      if (!controller.signal.aborted) status.textContent = error.message;
    }
  })();
}
