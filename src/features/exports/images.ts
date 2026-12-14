/** A photo prepared for embedding in a generated file. */
export interface ExportImage {
  dataUrl: string;
  base64: string;
  extension: 'jpeg' | 'png';
  width: number;
  height: number;
}

const cache = new Map<string, ExportImage | null>();

function extensionFor(type: string, url: string): 'jpeg' | 'png' {
  if (type.includes('png') || /\.png($|\?)/i.test(url)) return 'png';
  return 'jpeg';
}

/**
 * Reads a stored photo as a data URL plus its natural size. Photos live in the
 * same workspace as the app, so no cross-origin request is involved.
 */
export async function loadExportImage(url: string | null | undefined): Promise<ExportImage | null> {
  if (!url) return null;
  if (cache.has(url)) return cache.get(url) ?? null;

  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`photo ${response.status}`);
    const blob = await response.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });

    const size = await new Promise<{ width: number; height: number }>((resolve) => {
      const image = new Image();
      image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
      image.onerror = () => resolve({ width: 1, height: 1 });
      image.src = dataUrl;
    });

    const result: ExportImage = {
      dataUrl,
      base64: dataUrl.split(',')[1] ?? '',
      extension: extensionFor(blob.type, url),
      width: size.width,
      height: size.height,
    };
    cache.set(url, result);
    return result;
  } catch {
    cache.set(url, null);
    return null;
  }
}

/** Loads every photo for a set of rows, keeping the row order. */
export async function loadRowImages(urls: (string | null | undefined)[]): Promise<(ExportImage | null)[]> {
  return Promise.all(urls.map((url) => loadExportImage(url)));
}
