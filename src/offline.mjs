export { createDraft, markdown, CATEGORY, CONDITION, CONDITION_CHOICES } from './core.mjs';
import {
  validatePhotoOptions,
  validateDimensions,
  photoDisclosure,
  PHOTO_MAX_BYTES,
  DEMO_SHA256,
  DEMO_LABEL,
  DEMO_NOTICE,
} from './photo-policy.mjs';
const canvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
const hash = async (bytes) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
export async function detectPhotoType(file) {
  if (
    !(file instanceof Blob) ||
    !file.size ||
    file.size > PHOTO_MAX_BYTES ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
  )
    throw Error('Invalid photo file');
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const matches = (offset, ...values) => values.every((value, i) => bytes[offset + i] === value);
  let type;
  if (matches(0, 0xff, 0xd8, 0xff)) type = 'image/jpeg';
  if (matches(0, 0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10)) type = 'image/png';
  if (matches(0, 82, 73, 70, 70) && matches(8, 87, 69, 66, 80)) type = 'image/webp';
  if (type !== file.type) throw Error('Invalid photo signature');
  return type;
}
export async function processBrowserPhoto(file, options = {}) {
  const format = await detectPhotoType(file);
  const originalSha256 = await hash(await file.arrayBuffer());
  const synthetic = originalSha256 === DEMO_SHA256;
  let image;
  try {
    image = await createImageBitmap(file, { imageOrientation: 'from-image' });
    validateDimensions(image.width, image.height);
    const p = validatePhotoOptions(options, image.width, image.height);
    const rotated = canvas(p.rotatedWidth, p.rotatedHeight),
      rc = rotated.getContext('2d');
    if (!rc) throw Error('Canvas unsupported');
    rc.translate(rotated.width / 2, rotated.height / 2);
    rc.rotate((p.rotate * Math.PI) / 180);
    rc.drawImage(image, -image.width / 2, -image.height / 2);
    const result = canvas(p.outputWidth, p.outputHeight),
      c = result.getContext('2d');
    if (!c) throw Error('Canvas unsupported');
    if (p.format === 'jpeg') {
      c.fillStyle = 'white';
      c.fillRect(0, 0, result.width, result.height);
    }
    c.filter = 'brightness(' + p.brightness + ')';
    const { left, top, width, height } = p.crop || {
      left: 0,
      top: 0,
      width: rotated.width,
      height: rotated.height,
    };
    c.drawImage(rotated, left, top, width, height, 0, 0, result.width, result.height);
    if (synthetic) {
      c.filter = 'none';
      c.fillStyle = '#162f2a';
      c.fillRect(0, result.height - 48, result.width, 48);
      c.fillStyle = 'white';
      c.font = 'bold 24px sans-serif';
      c.textAlign = 'center';
      c.fillText(DEMO_LABEL, result.width / 2, result.height - 16);
    }
    const blob = await new Promise((resolve, reject) =>
      result.toBlob(
        (b) => (b ? resolve(b) : reject(Error('Photo export failed.'))),
        p.format === 'png' ? 'image/png' : 'image/jpeg',
        0.9,
      ),
    );
    const manifest = {
      originalSha256,
      outputSha256: await hash(await blob.arrayBuffer()),
      original: { width: image.width, height: image.height, format, bytes: file.size },
      output: { width: result.width, height: result.height, format: p.format, bytes: blob.size },
      adjustments: p,
      disclosure: photoDisclosure(p),
    };
    if (synthetic) {
      manifest.synthetic = true;
      manifest.disclosure.push(DEMO_NOTICE);
    }
    return { blob, manifest, original: file };
  } finally {
    image?.close();
  }
}
