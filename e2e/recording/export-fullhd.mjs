import { existsSync, renameSync } from 'node:fs';
import { dirname, basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const source = process.argv[2];
if (!source || !existsSync(source)) throw new Error('Usage: node e2e/recording/export-fullhd.mjs <video-fullhd.webm>');
const root = fileURLToPath(new URL('../../', import.meta.url));
const dir = join(root, 'work/tutorial/fullhd');
const candidates = [
  process.env.TUTORIAL_FFMPEG,
  'ffmpeg',
  '/Applications/Open Design.app/Contents/Resources/app/node_modules/@ffmpeg-installer/darwin-arm64/ffmpeg',
  '/opt/homebrew/bin/ffmpeg',
].filter(Boolean);
const ff = candidates.find(path => {
  const r = spawnSync(path, ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  return r.status === 0 && /\blibx264\b/.test(r.stdout) && /\baac\b/.test(r.stdout);
});
if (!ff) throw new Error('Không tìm thấy FFmpeg có libx264 + AAC. Cài FFmpeg đầy đủ hoặc đặt TUTORIAL_FFMPEG.');
const intro = join(dir, 'Intro-FullHD.png');
const outro = join(dir, 'Outro-FullHD.png');
const music = join(root, 'work/V5/Piano/Le-Duong-Piano-35s.m4a');
for (const f of [intro, outro, music]) if (!existsSync(f)) throw new Error(`Thiếu tài nguyên: ${f}`);

const inspect = spawnSync(ff, ['-hide_banner', '-i', source], { encoding: 'utf8' }).stderr;
const duration = /Duration: (\d+):(\d+):(\d+(?:\.\d+)?)/.exec(inspect ?? '');
if (!duration || !/Video:.*\b1920x1080\b/.test(inspect)) {
  throw new Error('Nguồn video không phải 1920x1080 gốc — không upscale bản 900p.');
}
const seconds = Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]);
const trimStart = 0.8;
const trimEnd = 1;
const body = Math.floor((seconds - trimStart - trimEnd) * 25) / 25;
if (body < 90) throw new Error('Video quá ngắn, có thể là bản quay chưa hoàn tất.');
const introSec = 4, outroSec = 4.48, total = body + introSec + outroSec;
const loopCount = Math.max(2, Math.ceil((total - 2) / 33));
const audioPads = Array.from({ length: loopCount }, (_, i) => `[a${i}]`);
const audioGraph = [`[3:a]asplit=${loopCount}${audioPads.join('')}`];
let previous = audioPads[0];
for (let i = 1; i < loopCount; i++) {
  const next = `[mix${i}]`;
  audioGraph.push(`${previous}${audioPads[i]}acrossfade=d=2:c1=tri:c2=tri${next}`);
  previous = next;
}
audioGraph.push(`${previous}atrim=duration=${total},asetpts=PTS-STARTPTS,volume=0.60,afade=t=in:st=0:d=1,afade=t=out:st=${total - 2.5}:d=2.5[a]`);
const filter = [
  '[0:v]format=yuv420p,setsar=1,setpts=PTS-STARTPTS[v0]',
  '[1:v]fps=25,format=yuv420p,setsar=1,setpts=PTS-STARTPTS[v1]',
  '[2:v]format=yuv420p,setsar=1,setpts=PTS-STARTPTS[v2]',
  '[v0][v1][v2]concat=n=3:v=1:a=0[v]',
  ...audioGraph,
].join(';');
const final = join(dirname(source), basename(source).replace(/\.webm$/, '-50-anh-Piano-Le-Duong.mp4'));
const temp = final.replace(/\.mp4$/, '.tmp.mp4');
const result = spawnSync(ff, [
  '-hide_banner', '-loglevel', 'warning', '-nostdin', '-y',
  '-loop', '1', '-framerate', '25', '-t', String(introSec), '-i', intro,
  '-ss', String(trimStart), '-t', String(body), '-i', source,
  '-loop', '1', '-framerate', '25', '-t', String(outroSec), '-i', outro,
  '-i', music, '-filter_complex', filter, '-map', '[v]', '-map', '[a]',
  '-c:v', 'libx264', '-preset', 'fast', '-crf', '14', '-pix_fmt', 'yuv420p',
  '-threads', '6', '-r', '25', '-c:a', 'aac', '-b:a', '192k',
  '-movflags', '+faststart', '-t', String(total), temp,
], { stdio: 'inherit' });
if (result.status !== 0) throw new Error('FFmpeg xuất lỗi. Bản quay WebM gốc vẫn còn.');
const verify = spawnSync(ff, ['-v', 'error', '-i', temp, '-f', 'null', '-'], { encoding: 'utf8' });
if (verify.status !== 0 || verify.stderr.trim()) throw new Error(`Video xuất ra có lỗi giải mã: ${verify.stderr}`);
renameSync(temp, final);
console.log(`\nMP4 Full HD (50 ảnh + piano Lễ Đường): ${final}`);
