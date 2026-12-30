export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;
const FPS = 30;

export async function encodeStoryVideo(duration, draw, { onProgress = () => {}, signal } = {}) {
  const { Output, Mp4OutputFormat, BufferTarget, CanvasSource, Quality, canEncodeVideo } = await import('./vendor/story-encoder.js');
  const quality = new Quality({ bitrate: 5_000_000 });
  if (!await canEncodeVideo('avc', { width: STORY_WIDTH, height: STORY_HEIGHT, quality })) {
    throw new Error('MP4 export needs a browser with H.264 video encoding. Try the latest Chrome, Edge, or Safari.');
  }
  signal?.throwIfAborted();
  const canvas = document.createElement('canvas');
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Your browser could not create the video canvas.');
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const source = new CanvasSource(canvas, { codec: 'avc', quality, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: FPS });
  const totalFrames = Math.round(duration * FPS);
  try {
    await output.start();
    for (let frame = 0; frame < totalFrames; frame++) {
      signal?.throwIfAborted();
      draw(ctx, frame / FPS);
      await source.add(frame / FPS, 1 / FPS);
      if (frame % 6 === 0) {
        onProgress(Math.round(frame / totalFrames * 100));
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
