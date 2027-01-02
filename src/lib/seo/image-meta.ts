import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export type RasterImageType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

export type RasterImageMeta = {
  width: number;
  height: number;
  type: RasterImageType;
};

function u16be(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function u16le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function u24le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function readJpegSize(bytes: Uint8Array): { width: number; height: number } {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 2;
      continue;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = u16be(bytes, offset + 2);
    if (length < 2 || offset + 2 + length > bytes.length) {
      break;
    }
    // SOF0–SOF3, SOF5–SOF7, SOF9–SOF11, SOF13–SOF15
    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isSof) {
      return {
        height: u16be(bytes, offset + 5),
        width: u16be(bytes, offset + 7),
      };
    }
    offset += 2 + length;
  }
  throw new Error('JPEG sin marcador SOF');
}

function readPngSize(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.length < 24) throw new Error('PNG incompleto');
  return {
    width: (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19],
    height: (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23],
  };
}

function readGifSize(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.length < 10) throw new Error('GIF incompleto');
  return {
    width: u16le(bytes, 6),
    height: u16le(bytes, 8),
  };
}

function readWebpSize(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.length < 30) throw new Error('WebP incompleto');
  const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
  if (chunk === 'VP8X') {
    return {
      width: u24le(bytes, 24) + 1,
      height: u24le(bytes, 27) + 1,
    };
  }
  if (chunk === 'VP8L') {
    const b0 = bytes[21];
    const b1 = bytes[22];
    const b2 = bytes[23];
    const b3 = bytes[24];
    return {
      width: 1 + (((b1 & 0x3f) << 8) | b0),
      height: 1 + (((b3 & 0xf) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
    };
  }
  if (chunk === 'VP8 ') {
    return {
      width: u16le(bytes, 26) & 0x3fff,
      height: u16le(bytes, 28) & 0x3fff,
    };
  }
  throw new Error(`WebP no soportado: ${chunk}`);
}

export function rasterImageMetaFromBytes(bytes: Uint8Array): RasterImageMeta {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    const size = readJpegSize(bytes);
    return { ...size, type: 'image/jpeg' };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    const size = readPngSize(bytes);
    return { ...size, type: 'image/png' };
  }
  if (
    bytes.length >= 12 &&
    String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) === 'RIFF' &&
    String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) === 'WEBP'
  ) {
    const size = readWebpSize(bytes);
    return { ...size, type: 'image/webp' };
  }
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x39 || bytes[4] === 0x37) &&
    bytes[5] === 0x61
  ) {
    const size = readGifSize(bytes);
    return { ...size, type: 'image/gif' };
  }
  throw new Error('Formato de imagen no reconocido');
}

export function readRasterImageMeta(filePath: string): RasterImageMeta {
  return rasterImageMetaFromBytes(readFileSync(filePath));
}

function urlToRelativePath(publicUrl: string): string {
  const clean = publicUrl.replace(/^https?:\/\/[^/]+/i, '').split('?')[0].split('#')[0];
  return clean.replace(/^\/+/, '');
}

export function publicUrlToFilePath(publicUrl: string, rootDir = process.cwd()): string {
  return join(rootDir, 'public', urlToRelativePath(publicUrl));
}

export function distUrlToFilePath(publicUrl: string, rootDir = process.cwd()): string {
  return join(rootDir, 'dist', urlToRelativePath(publicUrl));
}
