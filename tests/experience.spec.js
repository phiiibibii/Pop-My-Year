import { test, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const output = process.env.PREVIEW_OUTPUT_DIR;
async function createInvitation(page) {
  await page.goto('/');
  await page.locator('#creator-name').fill('Althea');
  await page.getByRole('button', { name: 'Create my link' }).click();
  await expect(page.locator('#share')).toBeVisible();
  return page.locator('#public-link').inputValue();
}

async function captureVideoCaptions(page) {
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    window.videoCaptions = new Set();
    CanvasRenderingContext2D.prototype.fillText = function (caption, ...position) {
      if (this.canvas.width === 1080 && this.canvas.height === 1920) window.videoCaptions.add(String(caption));
      return fillText.call(this, caption, ...position);
    };
  });
}

test('Pocket Letter has real transparency, and desktop panels fit', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  const alpha = await page.locator('.brand img').evaluate(async img => {
    await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let transparent = 0, opaque = 0;
    for (let i = 3; i < d.length; i += 4) { if (d[i] === 0) transparent++; if (d[i] >= 240) opaque++; }
    return { transparent, opaque, corner: d[3] };
  });
  expect(alpha.corner).toBe(0); expect(alpha.transparent).toBeGreaterThan(100000); expect(alpha.opaque).toBeGreaterThan(100000);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('.site-header')).toHaveCSS('background-color', 'rgb(239, 255, 253)');
  await expect(page.locator('html')).toHaveCSS('scrollbar-color', 'rgb(129, 192, 247) rgb(11, 24, 51)');
  expect(await page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage)).toContain('night-sky-desktop-hd.webp');
  if (output) { await mkdir(output, { recursive: true }); await page.screenshot({ path: path.join(output, 'popmyyear-desktop.png'), fullPage: true }); }
  const createLink = page.getByRole('button', { name: 'Create my link' });
  await createLink.hover();
  await expect(createLink).toHaveCSS('translate', '0px -3px');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(createLink).toHaveCSS('translate', 'none');
  expect(errors).toEqual([]);
});

test('The sharing page has one copy button and inbox recovery is in My Letters', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const publicLink = await createInvitation(page);
  const inbox = new URL(publicLink).searchParams.get('to');
  const share = page.locator('#share');
  await expect(share.getByRole('button', { name: /Copy/ })).toHaveCount(1);
  if (output) await page.screenshot({ path: path.join(output, 'popmyyear-share.png'), fullPage: true });
  await share.getByRole('button', { name: 'Copy link', exact: true }).click();
  await expect(share.getByRole('status')).toHaveText('Invitation link copied.');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(publicLink);

  await page.route(`**/api/inboxes/${inbox}/mine`, route => route.fulfill({
    json: {
      id: inbox, name: 'Althea', count: 0, timeZone: 'Asia/Manila', locked: true, letters: [],
      serverNow: Date.UTC(2026, 11, 30), opensAt: Date.UTC(2026, 11, 31, 16)
    }
  }));
  await page.getByRole('link', { name: 'My Letters', exact: true }).click();
  const locked = page.locator('#locked');
  await expect(locked).toBeVisible();
  await expect(locked.locator('img[src*="pocket-letter"]')).toHaveCount(0);
  if (output) await page.screenshot({ path: path.join(output, 'popmyyear-my-letters.png'), fullPage: true });
  await locked.getByText('Private inbox link', { exact: true }).click();
  await locked.getByRole('button', { name: 'Copy private link' }).click();
  await expect(locked.getByRole('status')).toHaveText('Private inbox link copied.');
  const recovery = new URL(await page.evaluate(() => navigator.clipboard.readText()));
  expect(recovery.searchParams.get('inbox')).toBe(inbox);
  expect(new URLSearchParams(recovery.hash.slice(1)).get('key')).toMatch(/^[\w-]{43}$/);
});

test('hover previews each firework without changing the selected choice', async ({ page }) => {
  const link = await createInvitation(page);
  await page.goto(link);
  await page.getByLabel('Your letter', { exact: true }).fill('Thank you for making this year a little brighter.');
  await page.getByRole('button', { name: 'Choose my firework' }).click();
  await expect(page.locator('#choose')).toBeVisible();
  for (const name of ['rose-pop', 'blue-tide', 'crimson-gold', 'golden-hour', 'mint-spark', 'violet-bloom']) {
    const choice = page.locator(`.effect-choice:has(input[value="${name}"])`);
    await choice.hover();
    await expect(choice.locator('canvas')).toHaveCount(1);
    await expect(page.locator('#preview-stage canvas')).toHaveCount(1);
    await expect(page.locator('input[value="blue-tide"]')).toBeChecked();
  }
  await page.locator('.effect-choice').filter({ hasText: 'Mint Spark' }).click();
  await expect(page.locator('input[value="mint-spark"]')).toBeChecked();
  await page.getByRole('button', { name: 'Seal and send' }).click();
  await expect(page.locator('#message-title')).toHaveText('Your letter is sealed.');
});

test('Story creates a playable 1080×1920 eight-second H.264 MP4', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await captureVideoCaptions(page);
  await createInvitation(page);
  await page.getByRole('button', { name: 'Save Story video' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Make my Story video' }).click();
  await expect(page.locator('#story-download')).toBeVisible({ timeout: 150_000 });
  const video = page.locator('#story-result');
  await expect(video).toBeVisible();
  await expect.poll(() => video.evaluate(v => v.readyState)).toBeGreaterThanOrEqual(2);
  const info = await video.evaluate(v => ({ width: v.videoWidth, height: v.videoHeight, duration: v.duration, error: v.error?.message }));
  expect(info.width).toBe(1080); expect(info.height).toBe(1920); expect(info.duration).toBeCloseTo(8, 1); expect(info.error).toBeUndefined();
  expect(await page.evaluate(() => [...window.videoCaptions])).toEqual([
    'PopMyYear', 'Meet me', 'at midnight.', 'A NEW YEAR LETTER FOR', 'Althea', 'OPENS JANUARY 1 · 00:00'
  ]);
  const downloadPromise = page.waitForEvent('download');
  await page.locator('#story-download').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('pop-my-year-story.mp4');
  if (output) {
    await mkdir(output, { recursive: true });
    await download.saveAs(path.join(output, 'popmyyear-story-althea.mp4'));
    await video.evaluate(v => { v.pause(); v.currentTime = 2.4; });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(output, 'popmyyear-story-preview.png'), fullPage: true });
  }
  await page.getByRole('button', { name: 'Close Story preview' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(errors).toEqual([]);
});

test('Letter Wrapped exports a five-second MP4 without letter text or sender names', async ({ page }) => {
  const id = 'wrapped-demo';
  const letters = [
    { id: 'test-1', opened: true, firework: 'blue-tide', sender: 'Sample Sender', message: 'First private sample letter.' },
    { id: 'test-2', opened: true, firework: 'golden-hour', sender: null, message: 'Second private sample letter.' }
  ];
  await page.route(`**/api/inboxes/${id}/mine`, route => route.fulfill({
    json: { id, name: 'Althea', locked: false, count: letters.length, letters }
  }));
  await captureVideoCaptions(page);
  await page.goto(`/?view=inbox&inbox=${id}#key=${'T'.repeat(43)}`);
  await expect(page.getByText(letters[0].message)).toBeVisible();
  expect(await page.locator('.letter-body').evaluate(element => getComputedStyle(element).fontFamily)).toContain('Courier Prime');
  expect(await page.locator('.letter-card strong').evaluate(element => getComputedStyle(element).fontFamily)).toContain('Lobster Two');
  await expect(page.locator('#reveal-stage canvas, #reveal-stage img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Make Letter Wrapped video' }).click();

  const studio = page.getByRole('dialog', { name: 'Letter Wrapped' });
  const download = studio.getByRole('link', { name: 'Download MP4' });
  await expect(download).toBeVisible({ timeout: 100_000 });
  await expect(download).toHaveAttribute('download', 'pop-my-year-letter-wrapped.mp4');
  const video = studio.locator('video');
  await expect.poll(() => video.evaluate(element => element.readyState)).toBeGreaterThanOrEqual(2);
  const { width, height, duration } = await video.evaluate(element => ({
    width: element.videoWidth, height: element.videoHeight, duration: element.duration
  }));
  expect([width, height]).toEqual([1080, 1920]);
  expect(duration).toBeCloseTo(5, 1);
  expect(await page.evaluate(() => [...window.videoCaptions].sort())).toEqual(['✦', 'Happy', 'New Year', 'Althea!'].sort());
  expect(await page.evaluate(() => [...document.fonts].filter(font => font.status === 'loaded').map(font => font.family))).toEqual(
    expect.arrayContaining(['Courier Prime', 'Lobster Two'])
  );
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('tap preview, Story dialog and reduced-motion layout work', async ({ page }) => {
    const link = await createInvitation(page);
    await expect(page.locator('.site-header')).toHaveCSS('background-color', 'rgb(239, 255, 253)');
    const sky = () => page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage);
    expect(await sky()).toContain('night-sky-mobile-hd.webp');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(sky).toContain('night-sky-mobile-hd-still.png');
    if (output) {
      await mkdir(output, { recursive: true });
      await page.screenshot({ path: path.join(output, 'popmyyear-mobile.png'), fullPage: true });
    }
    await page.getByRole('button', { name: 'Save Story video' }).tap();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await page.getByRole('dialog').evaluate(d => d.scrollWidth <= d.clientWidth)).toBe(true);
    await page.getByRole('button', { name: 'Close Story preview' }).tap();
    await page.goto(link);
    await page.getByLabel('Your letter', { exact: true }).fill('A wish for a lovely new year.');
    await page.getByRole('button', { name: 'Choose my firework' }).tap();
    await page.locator('.effect-choice').filter({ hasText: 'Golden Hour' }).tap();
    await expect(page.locator('input[value="golden-hour"]')).toBeChecked();
    await page.getByRole('button', { name: 'Preview effect' }).tap();
    await expect(page.locator('#preview-stage canvas')).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});
