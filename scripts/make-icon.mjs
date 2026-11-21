import { chromium } from 'playwright-core';
import pngToIco from 'png-to-ico';
import fs from 'node:fs';
import path from 'node:path';

const EXECUTABLE_PATH = 'C:\\Users\\gigabyte\\AppData\\Local\\ms-playwright\\chromium-1255\\chrome-win64\\chrome.exe';
const SRC = path.resolve('logo.png');
const OUT_DIR = path.resolve('build');
const SIZES = [16, 24, 32, 48, 64, 128, 256];

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const data = fs.readFileSync(SRC).toString('base64');

  const browser = await chromium.launch({ executablePath: EXECUTABLE_PATH, headless: true });
  const written = [];

  for (const size of SIZES) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    const radius = Math.round(size * 0.19);
    await page.setContent(`
      <html>
        <body style="margin:0;width:${size}px;height:${size}px;background:transparent">
          <div style="width:${size}px;height:${size}px;background:#fff;border-radius:${radius}px;
                      display:flex;align-items:center;justify-content:center">
            <img src="data:image/png;base64,${data}"
                 style="width:88%;height:88%;object-fit:contain" />
          </div>
        </body>
      </html>
    `);
    await page.waitForTimeout(120);

    const file = path.join(OUT_DIR, `icon-${size}.png`);
    await page.screenshot({ path: file, omitBackground: true });
    written.push({ size, file });
    await page.close();
  }

  await browser.close();

  const ico = await pngToIco(written.map((entry) => entry.file));
  fs.writeFileSync(path.join(OUT_DIR, 'icon.ico'), ico);

  // The 256px render doubles as the generic PNG icon electron-builder wants.
  fs.copyFileSync(path.join(OUT_DIR, 'icon-256.png'), path.join(OUT_DIR, 'icon.png'));

  // Small renders are build inputs only.
  for (const entry of written) {
    if (entry.size !== 256) fs.rmSync(entry.file, { force: true });
  }

  console.log('icon.ico bytes:', fs.statSync(path.join(OUT_DIR, 'icon.ico')).size);
  console.log('icon.png bytes:', fs.statSync(path.join(OUT_DIR, 'icon.png')).size);
}

main().catch((e) => {
  console.error('ERR:', e.message);
  process.exit(1);
});
