import { jpeg, png, webp } from '../../../test/fixtures/cover-images.js';
import { imageFacts } from './image-facts.js';

describe('imageFacts', () => {
  it('reads the type and the size of a JPEG, a PNG and a WebP from their first bytes', () => {
    expect(imageFacts(jpeg(600, 900))).toEqual({ type: 'jpeg', width: 600, height: 900 });
    expect(imageFacts(png(320, 480))).toEqual({ type: 'png', width: 320, height: 480 });
    expect(imageFacts(webp(500, 800))).toEqual({ type: 'webp', width: 500, height: 800 });
  });

  it('skips the JPEG segments before the frame', () => {
    const exif = Buffer.from([0xff, 0xe1, 0x00, 0x08, 1, 2, 3, 4, 5, 6]);
    const image = jpeg(600, 900);
    expect(imageFacts(Buffer.concat([image.subarray(0, 2), exif, image.subarray(2)]))).toEqual({ type: 'jpeg', width: 600, height: 900 });
  });

  it('answers null for anything else: a GIF, HTML, a truncated JPEG, an empty body', () => {
    expect(imageFacts(Buffer.from('GIF89a\x01\x00\x01\x00', 'latin1'))).toBeNull();
    expect(imageFacts(Buffer.from('<html><body>Not found</body></html>'))).toBeNull();
    expect(imageFacts(jpeg(600, 900).subarray(0, 12))).toBeNull();
    expect(imageFacts(Buffer.alloc(0))).toBeNull();
  });
});
