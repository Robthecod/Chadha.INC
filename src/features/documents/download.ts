/**
 * Opens a document. Cloud mode returns a short-lived signed URL; local demo
 * mode returns a data URL, which browsers refuse to open as a top-level page,
 * so it is converted to a Blob download instead.
 *
 * The signed URL is obtained asynchronously, so `window.open` would be blocked
 * by popup blockers (it is no longer inside the click gesture). Clicking an
 * anchor instead is always allowed and keeps `noopener`.
 */
export async function openDocument(url: string, fileName: string): Promise<void> {
  if (url.startsWith('data:')) {
    const response = await fetch(url);
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    return;
  }

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}
