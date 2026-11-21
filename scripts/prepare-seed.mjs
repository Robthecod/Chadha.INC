import fs from 'node:fs';
import path from 'node:path';

const SOURCE_STATE = path.resolve('data/local-state.json');
const SOURCE_PHOTOS = path.resolve('data/product-photos');
const TARGET = path.resolve('build/seed');

/**
 * Stages the workspace that is currently in the repo so a freshly installed
 * desktop app opens with that catalogue instead of empty demo data.
 * Missing sources are fine — the app simply starts with its own seed.
 */
function main() {
  fs.rmSync(TARGET, { recursive: true, force: true });
  fs.mkdirSync(TARGET, { recursive: true });

  if (!fs.existsSync(SOURCE_STATE)) {
    console.log('prepare-seed: no data/local-state.json, desktop app will start fresh');
    return;
  }

  fs.copyFileSync(SOURCE_STATE, path.join(TARGET, 'local-state.json'));

  let photos = 0;
  if (fs.existsSync(SOURCE_PHOTOS)) {
    const photoTarget = path.join(TARGET, 'product-photos');
    fs.mkdirSync(photoTarget, { recursive: true });

    for (const name of fs.readdirSync(SOURCE_PHOTOS)) {
      const source = path.join(SOURCE_PHOTOS, name);
      if (!fs.statSync(source).isFile()) continue;
      fs.copyFileSync(source, path.join(photoTarget, name));
      photos += 1;
    }
  }

  const stateSize = fs.statSync(path.join(TARGET, 'local-state.json')).size;
  console.log(`prepare-seed: staged workspace (${stateSize} bytes) and ${photos} photo(s)`);
}

main();
