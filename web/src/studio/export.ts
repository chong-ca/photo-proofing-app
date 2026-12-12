import type { AlbumDetail, Comment, PrintMark } from '@trap-anh/shared';
import { printOptions } from '../album/print-photos';

export type ExportScope = 'picked' | 'all' | PrintMark['kind'];

export interface ExportRow {
  fileName: string;
  folder: string;
  pickedBy: string[];
  comments: Comment[];
  hasEdited: boolean;
}

export function buildExportRows(album: AlbumDetail, comments: Comment[], scope: ExportScope): ExportRow[] {
  const folders = new Map(album.folders.map((f) => [f.id, f.name]));
  const names = new Map(album.choosers.map((c) => [c.id, c.displayName]));
  const byPhoto = new Map<string, Comment[]>();
  for (const c of comments) byPhoto.set(c.photoId, [...(byPhoto.get(c.photoId) ?? []), c]);
  const printOption = printOptions.find(({ kind }) => kind === scope);
  const photos = album.photos.filter((photo) => {
    if (printOption) return photo[printOption.flag] === true;
    return scope === 'all' || photo.pickedBy.length > 0;
  });
  return photos.map((p) => ({
    fileName: p.fileName,
    folder: folders.get(p.folderId) ?? '',
    pickedBy: p.pickedBy.map((id) => names.get(id) ?? '?'),
    comments: byPhoto.get(p.id) ?? [],
    hasEdited: p.edited !== null,
  }));
}

function displayName(fileName: string, withExtension: boolean): string {
  return withExtension ? fileName : fileName.replace(/\.[^.]+$/, '');
}

/** Dán vào ô lọc Text của Lightroom (Library Filter, chế độ "Contains") hoặc Capture One. */
export function lightroomFilter(rows: ExportRow[], withExtension: boolean): string {
  return uniqueNames(rows, withExtension).join(', ');
}

export function plainList(rows: ExportRow[], withExtension: boolean): string {
  return uniqueNames(rows, withExtension).join('\n');
}

// Hai thư mục có thể trùng tên file: danh sách lọc chỉ cần mỗi tên một lần.
function uniqueNames(rows: ExportRow[], withExtension: boolean): string[] {
  return [...new Set(rows.map((r) => displayName(r.fileName, withExtension)))];
}

const CSV_HEADER = ['STT', 'Tên file', 'Thư mục', 'Người chọn', 'Số góp ý', 'Tag', 'Nội dung góp ý', 'Có bản chỉnh sửa'];

/** CSV mở thẳng bằng Excel: có BOM để tiếng Việt không lỗi font, xuống dòng CRLF. */
export function toCsv(rows: ExportRow[]): string {
  const lines = rows.map((r, i) => {
    const tags = [...new Set(r.comments.flatMap((c) => c.tags))];
    const bodies = r.comments.filter((c) => c.body).map((c) => `${c.author.name}: ${c.body}`);
    return [
      String(i + 1),
      r.fileName,
      r.folder,
      r.pickedBy.join(', '),
      String(r.comments.length),
      tags.join(', '),
      bodies.join(' | '),
      r.hasEdited ? 'Có' : 'Không',
    ];
  });
  return '﻿' + [CSV_HEADER, ...lines].map((cells) => cells.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function csvCell(value: string): string {
  // Ô bắt đầu bằng = + - @ bị Excel hiểu là công thức: góp ý của khách không được chạy thành công thức.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function downloadText(fileName: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
