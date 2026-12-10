export function folderNamesFromText(text: string): string[] {
  return text.split(/\r?\n/).map((name) => name.trim()).filter(Boolean);
}
