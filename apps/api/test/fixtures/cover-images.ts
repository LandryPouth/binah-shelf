/** Image headers for the cover tests (story 15-01): the first bytes of a real file, padded to `padTo`. */

/** A JPEG's first bytes up to its SOF0 frame: `width` × `height`. */
export function jpeg(width: number, height: number, padTo = 2048): Buffer {
  const head = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, ...Buffer.from('JFIF\0'), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]);
  const body = Buffer.concat([head, sof]);
  return Buffer.concat([body, Buffer.alloc(Math.max(0, padTo - body.length))]);
}

export function png(width: number, height: number, padTo = 2048): Buffer {
  const ihdr = Buffer.alloc(25);
  ihdr.writeUInt32BE(13, 0);
  ihdr.write('IHDR', 4, 'latin1');
  ihdr.writeUInt32BE(width, 8);
  ihdr.writeUInt32BE(height, 12);
  const body = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), ihdr]);
  return Buffer.concat([body, Buffer.alloc(Math.max(0, padTo - body.length))]);
}

export function webp(width: number, height: number, padTo = 2048): Buffer {
  const head = Buffer.alloc(30);
  head.write('RIFF', 0, 'latin1');
  head.writeUInt32LE(padTo - 8, 4);
  head.write('WEBPVP8X', 8, 'latin1');
  head.writeUInt32LE(10, 16);
  head.writeUIntLE(width - 1, 24, 3);
  head.writeUIntLE(height - 1, 27, 3);
  return Buffer.concat([head, Buffer.alloc(Math.max(0, padTo - head.length))]);
}
