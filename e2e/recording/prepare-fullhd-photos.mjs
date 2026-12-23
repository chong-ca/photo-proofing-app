import { mkdirSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
const root = fileURLToPath(new URL('../../', import.meta.url));
const output = join(root, 'work/tutorial/fullhd/photos');
const landing = ['studio-cover', 'embrace', 'portrait', 'garden', 'laughter', 'bouquet', 'dinner'];
const supplement = process.argv[2] ? resolve(process.argv[2]) : null;
const photoFiles = supplement && existsSync(supplement)
  ? readdirSync(supplement).filter(name => /\.(jpe?g|webp|png)$/i.test(name)).sort()
  : [];
if (supplement && photoFiles.length < 53) throw new Error('Thư mục ảnh bổ sung cần có ít nhất 53 ảnh khác nhau.');
const candidates = [process.env.TUTORIAL_FFMPEG, 'ffmpeg', '/Applications/Open Design.app/Contents/Resources/app/node_modules/@ffmpeg-installer/darwin-arm64/ffmpeg', '/opt/homebrew/bin/ffmpeg'].filter(Boolean);
const ff = candidates.find(path => spawnSync(path, ['-version'], { stdio: 'ignore' }).status === 0);
if (!ff) throw new Error('Cần FFmpeg để chuyển WebP và ảnh lớn thành JPG demo.');
mkdirSync(output, { recursive: true });
const files = landing.map(name => join(root, 'web/src/landing/images', name + '.webp'));
if (supplement) {
  // Chọn đều 53 ảnh khác nhau theo thứ tự của thư mục đã chỉ định, không lặp ảnh.
  for (let i = 0; i < 53; i++) {
    files.push(join(supplement, photoFiles[Math.floor(i * photoFiles.length / 53)]));
  }
}
for (const [i, source] of files.entries()) {
  const target = join(output, `MINH-LAN-${String(i + 1).padStart(3, '0')}.jpg`);
  // Không phóng to thumbnail landing: chỉ đổi format chất lượng cao.
  // Ảnh bổ sung giảm cạnh dài tối đa 2048px để tải nhanh, giữ màu và chi tiết.
  const options = i < landing.length ? [] : ['-vf', "scale='min(2048,iw)':'min(2048,ih)':force_original_aspect_ratio=decrease"];
  const converted = spawnSync(ff, ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-i', source, '-frames:v', '1', ...options, '-q:v', '2', target], { stdio: 'inherit' });
  if (converted.status !== 0) throw new Error(`Không chuyển được ${source}`);
}
console.log(`Đã chuẩn bị ${files.length} ảnh trong ${output}.`);
if (!supplement) console.log('Chỉ có 7 ảnh landing (gồm 6 ảnh gallery và 1 bìa). Chạy lại với thư mục 53+ ảnh bổ sung để tạo đủ 60 ảnh. Không tự ý lặp ảnh.');
