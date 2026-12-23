import { mkdirSync, existsSync, copyFileSync, readdirSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve, basename } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const root = fileURLToPath(new URL('../../', import.meta.url));
const base = join(root, 'work/tutorial/fullhd');
const destination = join(base, 'photos');
const generated = join(base, 'generated');
const landing = join(base, 'landing-source');
const candidates = [
  process.env.TUTORIAL_FFMPEG, 'ffmpeg',
  '/Applications/Open Design.app/Contents/Resources/app/node_modules/@ffmpeg-installer/darwin-arm64/ffmpeg',
  '/opt/homebrew/bin/ffmpeg',
].filter(Boolean);
const ff = candidates.find(path => spawnSync(path, ['-version'], { stdio: 'ignore' }).status === 0);
if (!ff) throw new Error('Cần FFmpeg đầy đủ.');
const display = ['embrace', 'portrait', 'garden', 'laughter', 'bouquet', 'dinner'];
const originalFiles = ['studio-cover', ...display].map(name => join(landing, name + '.jpg'));
for (const f of originalFiles) if (!existsSync(f)) throw new Error(`Thiếu ảnh gốc landing: ${f}`);
const sheetFiles = process.argv.slice(2,8).map(p => resolve(p));
const keyFiles = process.argv.slice(8,10).map(p => resolve(p));
if (sheetFiles.length !== 6 || keyFiles.length !== 2) throw new Error('Cần 6 contact sheet và 2 ảnh chân dung chi tiết.');
if (new Set([...sheetFiles, ...keyFiles]).size !== 8) throw new Error('Không được lặp nguồn ảnh.');
for (const f of [...sheetFiles, ...keyFiles]) if (!existsSync(f)) throw new Error(`Thiếu ảnh sinh mới: ${f}`);

mkdirSync(destination, { recursive: true });
mkdirSync(generated, { recursive: true });
const manifest=[];
let sequence=0;
function target() { return join(destination, `MINH-LAN-${String(++sequence).padStart(3, '0')}.jpg`); }
function preserve(file, role) {
  const path=target();copyFileSync(file,path);
  manifest.push({name:basename(path),role,source:basename(file)});
}
function jpeg(file, role, filter) {
  const path=target();
  const opts=filter ? ['-vf',filter] : [];
  const r=spawnSync(ff,['-hide_banner','-loglevel','error','-nostdin','-y','-i',file,'-frames:v','1',...opts,'-q:v','2',path],{stdio:'inherit'});
  if(r.status!==0)throw new Error(`Lỗi chuyển ảnh ${file}`);
  manifest.push({name:basename(path),role,source:basename(file),...(filter?{crop:filter}:{})});
}
// 001 là đúng ảnh bìa landing; 002 & 003 là ảnh in cổng/để bàn chi tiết hơn.
// 004–009 là toàn bộ 6 ảnh gallery gốc, không thay đổi nội dung.
preserve(originalFiles[0],'landing-cover');
for (const [i,key] of keyFiles.entries()) jpeg(key,i===0?'generated-gate-portrait':'generated-table-portrait');
for (const file of originalFiles.slice(1)) preserve(file,'landing-gallery');

for (const [n,sheet] of sheetFiles.entries()) {
  // Giữ nguyên một bản contact sheet và provenance để chỉnh lại sau này.
  copyFileSync(sheet,join(generated,`sheet-${n+1}.png`));
  const meta=spawnSync(ff,['-hide_banner','-i',sheet],{encoding:'utf8'}).stderr;
  const dim=/Video:.*?\b(\d{3,5})x(\d{3,5})\b/.exec(meta ?? '');
  if (!dim) throw new Error(`Không đọc được kích thước ${sheet}`);
  const width=Number(dim[1]),height=Number(dim[2]);
  if(Math.abs(width-height)>4)throw new Error(`Grid không vuông: ${sheet}`);
  for(let i=0;i<9 && sequence<60;i++){
    const col=i%3,row=Math.floor(i/3);
    const left=Math.floor(width*col/3)+2,top=Math.floor(height*row/3)+2;
    const right=Math.floor(width*(col+1)/3)-2,bottom=Math.floor(height*(row+1)/3)-2;
    const w=right-left,h=bottom-top;
    jpeg(sheet,'generated-gallery',`crop=${w}:${h}:${left}:${top}`);
  }
}
for(const [i,key] of keyFiles.entries())copyFileSync(key,join(generated,`portrait-${i+1}.png`));
if(sequence!==60)throw new Error(`Sai số ảnh: ${sequence}`);
const hashes=manifest.map(m=>createHash('sha256').update(readFileSync(join(destination,m.name))).digest('hex'));
if(new Set(hashes).size!==60)throw new Error('Phát hiện file ảnh bị trùng.');
const actual=readdirSync(destination).filter(name=>/\.jpg$/i.test(name));
if(actual.length!==60)throw new Error(`Thư mục cần đúng 60 JPG, hiện có ${actual.length}`);
writeFileSync(join(base,'photo-manifest.json'),JSON.stringify({title:'Cưới Minh & Lan',count:60,landing:7,synthetic:53,notice:'Ảnh minh họa hư cấu; ảnh gốc landing được phục hồi từ ảnh nguồn. Không phải album khách hàng thật.',photos:manifest},null,2));
console.log(`Đã tạo đủ ${sequence} ảnh không trùng file: ${destination}`);
