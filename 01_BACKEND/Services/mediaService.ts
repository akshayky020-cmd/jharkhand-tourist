import crypto from 'node:crypto';

export function sanitizeMediaUrl(value: unknown): string {
  const url = String(value || '').trim();
  if (!url) return '';
  if (/^\/uploads\/[a-zA-Z0-9._/-]+$/.test(url)) return url;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function hasValidImageMagicBytes(buf: Buffer, ext: string): boolean {
  if (buf.length < 12) return false;
  if (ext === 'png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (ext === 'jpg' || ext === 'jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (ext === 'webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

export function createBookingCode(): string {
  const rand = crypto.randomInt(100000, 999999);
  return `JT-${new Date().getFullYear()}-${rand}`;
}
