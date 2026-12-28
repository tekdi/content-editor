import type { FileTypeOption } from '../types';

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** The accepted type for `file`, matched on extension (browsers report many of these types inconsistently). */
export function matchFileType(file: File, types: FileTypeOption[]): FileTypeOption | undefined {
  const ext = fileExtension(file.name);
  return types.find((t) => t.extension === ext);
}

export function typeLabel(t: FileTypeOption): string {
  return t.label ?? t.extension.toUpperCase();
}

/** `accept` attribute for the file input. */
export function acceptAttribute(types: FileTypeOption[]): string {
  return types.map((t) => `.${t.extension}`).join(',');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[i]}`;
}

export type PreviewKind = 'pdf' | 'video' | 'audio' | 'youtube' | 'other';

export function previewKind(mimeType: string | undefined): PreviewKind {
  if (!mimeType) return 'other';
  if (mimeType === 'video/x-youtube') return 'youtube';
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('audio/')) return 'audio';
  return 'other';
}
