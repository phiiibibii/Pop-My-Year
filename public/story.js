export async function saveStoryCard(invitation) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser can’t make a Story card.');
  const art = new Image();
  art.src = './assets/envelope-clock.png';
  await art.decode();
  await document.fonts.ready;

  ctx.fillStyle = '#eef8f7';
  ctx.fillRect(0, 0, 1080, 1920);
  ctx.fillStyle = '#7eccce';
  ctx.beginPath();
  ctx.roundRect(64, 160, 952, 1560, [50, 50, 205, 50]);
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#104d55';
  ctx.font = '700 36px "DM Sans", sans-serif';
  ctx.fillText('PopMyYear', 540, 302);
  ctx.font = '600 76px "DM Sans", sans-serif';
  ctx.fillText('A letter for', 540, 470);
  ctx.font = 'italic 122px "Instrument Serif", Georgia, serif';
  ctx.fillText(invitation.name, 540, 602, 815);

  const artWidth = 610;
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(art, 540 - artWidth / 2, 665, artWidth, artWidth * art.naturalHeight / art.naturalWidth);
  ctx.globalCompositeOperation = 'source-over';

  ctx.font = '600 32px "DM Sans", sans-serif';
  ctx.fillText('OPENS JANUARY 1, 2027 · 00:00', 540, 1260);
  ctx.font = '400 36px "DM Sans", sans-serif';
  ctx.fillText('Leave me a New Year letter', 540, 1400);

  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The Story card couldn’t be saved. Try again.');
  const download = document.createElement('a');
  const url = URL.createObjectURL(blob);
  download.href = url;
  download.download = 'pop-my-year-story.png';
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
