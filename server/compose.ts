import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chmod, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { workspaceUploadPath } from './workspace-storage';

const exec = promisify(execFile);
type Progress = (n: number, message: string) => void;

export type ProductionClip = { id: string; filename: string; start: number; end: number; hasAudio?: boolean };

function parseFrameRate(raw?: string): number | undefined {
  if (!raw) return undefined;
  const [num, den = '1'] = raw.split('/');
  const n = Number(num), d = Number(den);
  if (!Number.isFinite(n) || !Number.isFinite(d) || n <= 0 || d <= 0) return undefined;
  const value = n / d;
  return value >= 12 && value <= 60 ? Number(value.toFixed(3)) : undefined;
}

async function probeClipStream(file: string) {
  const { stdout } = await exec('ffprobe', [
    '-v', 'error', '-protocol_whitelist', 'file,pipe',
    '-show_entries', 'stream=codec_type,width,height,avg_frame_rate,r_frame_rate', '-of', 'json', file,
  ], { timeout: 20_000 });
  const streams = (JSON.parse(stdout).streams || []) as { codec_type?: string; width?: number; height?: number; avg_frame_rate?: string; r_frame_rate?: string }[];
  const video = streams.find(s => s.codec_type === 'video');
  return {
    hasAudio: streams.some(s => s.codec_type === 'audio'),
    width: video?.width,
    height: video?.height,
    fps: parseFrameRate(video?.avg_frame_rate) ?? parseFrameRate(video?.r_frame_rate),
  };
}

export async function composeProductionVideo(clips: ProductionClip[], width: number, height: number, progress: Progress) {
  const id = randomUUID(), filename = `final-${id}.mp4`;
  const provisional = workspaceUploadPath(`final-${id}.part.mp4`);
  const args = ['-nostdin', '-y', '-v', 'error'];
  const filters: string[] = [];
  const probed = await Promise.all(clips.map(clip => probeClipStream(workspaceUploadPath(clip.filename))));
  const detectedRates = probed.map(item => item.fps).filter((fps): fps is number => fps !== undefined);
  const targetFps = detectedRates.length
    ? (detectedRates.every(fps => Math.abs(fps - detectedRates[0]!) < 0.25) ? detectedRates[0]! : Math.min(30, Math.max(...detectedRates)))
    : 30;
  const stopPad = (1 / targetFps + 0.002).toFixed(3);
  for (const [index, clip] of clips.entries()) {
    const file = workspaceUploadPath(clip.filename);
    args.push('-protocol_whitelist', 'file,pipe', '-threads', '1', '-i', file);
    const info = probed[index]!;
    const hasAudio = clip.hasAudio ?? info.hasAudio;
    const upscaled = !!info.width && !!info.height && (info.width < width || info.height < height);
    const sharpen = upscaled ? ',unsharp=3:3:0.35:3:3:0.0' : '';
    const start = clip.start.toFixed(6), end = clip.end.toFixed(6), duration = (clip.end - clip.start).toFixed(6);
    filters.push(`[${index}:V:0]trim=start=${start}:end=${end},setpts=PTS-STARTPTS,scale=${width}:${height}:force_original_aspect_ratio=decrease:flags=lanczos${sharpen},pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,fps=${targetFps},setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=${stopPad},trim=duration=${duration}[v${index}]`);
    filters.push(hasAudio
      ? `[${index}:a:0]atrim=start=${start}:end=${end},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=${duration}[a${index}]`
      : `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=duration=${duration}[a${index}]`);
  }
  const duration = clips.reduce((sum, clip) => sum + clip.end - clip.start, 0);
  filters.push(`${clips.map((_, index) => `[v${index}][a${index}]`).join('')}concat=n=${clips.length}:v=1:a=1[video][audio]`);
  const startedAt = new Date().toISOString();
  try {
    progress(20, '正在按选定片段顺序拼接成片…');
    await exec('ffmpeg', [...args, '-filter_complex_threads', '1', '-filter_complex', filters.join(';'), '-map', '[video]', '-map', '[audio]',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-threads', '2', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-t', duration.toFixed(6), provisional],
    { timeout: 600_000, maxBuffer: 3 * 1024 * 1024 });
    await chmod(provisional, 0o600);
    await rename(provisional, workspaceUploadPath(filename));
    return { id, mode: 'veo-native' as const, sourceVideoIds: clips.map(clip => clip.id), voice: 'original', filename, url: `/media/${filename}`, duration, startedAt, finishedAt: new Date().toISOString() };
  } finally { await rm(provisional, { force: true }).catch(() => {}); }
}
