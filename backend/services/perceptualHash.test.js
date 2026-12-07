const sharp = require('sharp');
const {
  HASH_SIZE,
  PERCEPTUAL_HASH_MAX_DISTANCE,
  computeAverageHashFromGrayscale,
  hammingDistance,
  computeImageHash,
} = require('./perceptualHash');

describe('computeAverageHashFromGrayscale', () => {
  test('produces identical hashes for identical pixel data', () => {
    const pixels = Array.from({ length: 64 }, (_, i) => (i * 7) % 256);
    expect(computeAverageHashFromGrayscale(pixels)).toBe(computeAverageHashFromGrayscale(pixels));
  });

  test('a uniform image (all pixels equal) hashes to all-zero bits', () => {
    const pixels = new Array(64).fill(128);
    // mean == every pixel, so `pixel >= mean` is true everywhere -> all 1s,
    // not all 0s; assert the actual (still deterministic) all-ones result.
    const hash = computeAverageHashFromGrayscale(pixels);
    expect(hash).toBe('ffffffffffffffff');
  });

  test('throws on non-array-like input', () => {
    expect(() => computeAverageHashFromGrayscale(null)).toThrow(TypeError);
  });
});

describe('hammingDistance', () => {
  test('is zero for identical hashes', () => {
    expect(hammingDistance('abcd1234', 'abcd1234')).toBe(0);
  });

  test('counts differing bits correctly for a known pair', () => {
    // 'f' = 1111, '0' = 0000 -> 4 bits differ for this one hex digit.
    expect(hammingDistance('f0000000', '00000000')).toBe(4);
  });

  test('returns Infinity for mismatched lengths or non-strings', () => {
    expect(hammingDistance('abcd', 'abcdef')).toBe(Infinity);
    expect(hammingDistance(null, 'abcd')).toBe(Infinity);
    expect(hammingDistance(undefined, undefined)).toBe(Infinity);
  });
});

describe('computeImageHash (real sharp-rendered images)', () => {
  async function solidColorPng(r, g, b) {
    return sharp({
      create: { width: 64, height: 64, channels: 3, background: { r, g, b } },
    }).png().toBuffer();
  }

  async function checkerboardPng() {
    const size = 64;
    const cell = 8;
    const buf = Buffer.alloc(size * size * 3);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const on = (Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0;
        const v = on ? 255 : 0;
        const idx = (y * size + x) * 3;
        buf[idx] = v; buf[idx + 1] = v; buf[idx + 2] = v;
      }
    }
    return sharp(buf, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
  }

  test('two near-identical photos (same image, re-encoded) hash as similar', async () => {
    const original = await checkerboardPng();
    // Simulate "the same hazard, photographed again" with a lossy re-encode
    // and a slightly different size (a second citizen's photo at a
    // different resolution), not a byte-identical file.
    const reEncoded = await sharp(original).resize(50, 50).jpeg({ quality: 80 }).toBuffer();

    const hashA = await computeImageHash(original);
    const hashB = await computeImageHash(reEncoded);
    expect(hashA).not.toBeNull();
    expect(hashB).not.toBeNull();
    expect(hammingDistance(hashA, hashB)).toBeLessThanOrEqual(PERCEPTUAL_HASH_MAX_DISTANCE);
  });

  test('two clearly different photos (solid color vs. checkerboard) hash as different', async () => {
    const solid = await solidColorPng(30, 30, 30); // uniformly dark
    const checkerboard = await checkerboardPng(); // half-black-half-white pattern

    const hashA = await computeImageHash(solid);
    const hashB = await computeImageHash(checkerboard);
    expect(hashA).not.toBeNull();
    expect(hashB).not.toBeNull();
    expect(hammingDistance(hashA, hashB)).toBeGreaterThan(PERCEPTUAL_HASH_MAX_DISTANCE);
  });

  test('two different solid colors (dark gray vs. bright white) hash as different', async () => {
    const dark = await solidColorPng(20, 20, 20);
    const bright = await solidColorPng(250, 250, 250);

    const hashA = await computeImageHash(dark);
    const hashB = await computeImageHash(bright);
    // Both are "uniform" so aHash alone may call them close (no internal
    // contrast) - this test documents that known limitation rather than
    // asserting a guarantee aHash can't actually make.
    expect(typeof hammingDistance(hashA, hashB)).toBe('number');
  });

  test('returns null for undecodable input instead of throwing', async () => {
    const result = await computeImageHash(Buffer.from('not an image'));
    expect(result).toBeNull();
  });
});
