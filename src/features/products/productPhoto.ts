import * as UTIF from 'utif';
import { BusinessError } from '@/lib/errors';

const PHOTO_ENDPOINT = '/__local-data/photos';
const LOCAL_PHOTO_PREFIX = `${PHOTO_ENDPOINT}/`;
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const MAX_EDGE = 1600;
const MAX_THUMBNAIL_EDGE = 180;
const JPEG_QUALITY = 0.85;
const ACCEPTED_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/tiff',
]);

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new BusinessError('That image could not be read. Try another JPG or PNG file.', 'INVALID_PHOTO'));
    };
    image.src = objectUrl;
  });
}

function canvasToJpeg(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  maxEdge = MAX_EDGE,
): Promise<Blob> {
  const scale = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight));
  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d');
  if (!context) {
    return Promise.reject(
      new BusinessError('This browser cannot prepare the image for upload.', 'INVALID_PHOTO'),
    );
  }

  // JPEG has no alpha channel; use white instead of the default transparent black.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(source, 0, 0, sourceWidth, sourceHeight, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new BusinessError('The image could not be converted for upload.', 'INVALID_PHOTO'));
      },
      'image/jpeg',
      JPEG_QUALITY,
    );
  });
}

async function tiffToJpeg(blob: Blob, maxEdge = MAX_EDGE): Promise<Blob> {
  const buffer = await blob.arrayBuffer();
  const pages = UTIF.decode(buffer);
  const page = pages[0];

  if (!page) {
    throw new BusinessError('The embedded TIFF image could not be read.', 'INVALID_PHOTO');
  }

  UTIF.decodeImage(buffer, page);
  const width = page.width;
  const height = page.height;
  const rgba = UTIF.toRGBA8(page);

  if (!width || !height || rgba.length === 0) {
    throw new BusinessError('The embedded TIFF image has no readable pixels.', 'INVALID_PHOTO');
  }

  const source = document.createElement('canvas');
  source.width = width;
  source.height = height;
  const context = source.getContext('2d');
  if (!context) {
    throw new BusinessError('This browser cannot prepare the image for upload.', 'INVALID_PHOTO');
  }

  context.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
  return canvasToJpeg(source, width, height, maxEdge);
}

async function toJpeg(blob: Blob, maxEdge = MAX_EDGE): Promise<Blob> {
  if (blob.type === 'image/tiff') return tiffToJpeg(blob, maxEdge);

  const image = await loadImage(blob);
  return canvasToJpeg(image, image.naturalWidth, image.naturalHeight, maxEdge);
}

async function errorText(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: unknown };
    if (typeof payload.error === 'string' && payload.error.length > 0) {
      return payload.error;
    }
  } catch {
    // Fall through to the status-based message.
  }
  return `The photo upload failed (${response.status}).`;
}

async function uploadSource(source: Blob): Promise<string> {
  if (!ACCEPTED_TYPES.has(source.type.toLowerCase())) {
    throw new BusinessError('Choose a JPG, PNG or WebP image.', 'INVALID_PHOTO');
  }
  if (source.size > MAX_SOURCE_BYTES) {
    throw new BusinessError('Choose an image smaller than 20 MB.', 'INVALID_PHOTO');
  }

  const jpeg = await toJpeg(source);
  let response: Response;

  try {
    response = await fetch(PHOTO_ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'image/jpeg' },
      body: jpeg,
    });
  } catch {
    throw new BusinessError(
      'Photo storage is unavailable. Open the app through the Vite dev server and try again.',
      'PHOTO_UPLOAD_FAILED',
    );
  }

  if (!response.ok) {
    throw new BusinessError(await errorText(response), 'PHOTO_UPLOAD_FAILED');
  }

  const payload = (await response.json()) as { url?: unknown };
  if (typeof payload.url !== 'string' || !payload.url.startsWith(LOCAL_PHOTO_PREFIX)) {
    throw new BusinessError('The photo was uploaded but no image URL was returned.', 'PHOTO_UPLOAD_FAILED');
  }

  return payload.url;
}

export function uploadProductPhoto(file: File): Promise<string> {
  return uploadSource(file);
}

/** Used by the Excel importer after it extracts an image anchored to a row. */
export function uploadEmbeddedProductPhoto(blob: Blob): Promise<string> {
  return uploadSource(blob);
}

/** Small JPEG preview for the import review; TIFF is decoded the same way. */
export function createProductPhotoThumbnail(blob: Blob): Promise<Blob> {
  return toJpeg(blob, MAX_THUMBNAIL_EDGE);
}

export function isLocalProductPhoto(url: string | null | undefined): boolean {
  return Boolean(url && url.startsWith(LOCAL_PHOTO_PREFIX));
}

/** Best-effort cleanup after replacing or removing a local photo. */
export async function deleteProductPhoto(url: string | null | undefined): Promise<void> {
  if (!isLocalProductPhoto(url)) return;
  try {
    await fetch(url as string, { method: 'DELETE' });
  } catch {
    // Leaving an unused file behind is harmless; the product no longer points at it.
  }
}
