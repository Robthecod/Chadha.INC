"use strict";

const path = require("node:path");
const fs = require("node:fs");
const { rcedit } = require("rcedit");

/**
 * electron-builder normally does this itself, but its signing helper cannot
 * unpack on Windows installs without symlink privileges. We only need the
 * resource edit, so it is applied here instead.
 */
module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== "win32") return;

  const pkg = require(path.join(__dirname, "..", "package.json"));
  const appInfo = context.packager.appInfo;
  const exePath = path.join(context.appOutDir, `${appInfo.productFilename}.exe`);
  const iconPath = path.join(__dirname, "..", "build", "icon.ico");

  if (!fs.existsSync(exePath)) {
    throw new Error(`afterPack: expected executable at ${exePath}`);
  }
  if (!fs.existsSync(iconPath)) {
    throw new Error(`afterPack: missing icon at ${iconPath} (run scripts/make-icon.mjs)`);
  }

  await rcedit(exePath, {
    icon: iconPath,
    "file-version": pkg.version,
    "product-version": pkg.version,
    "version-string": {
      CompanyName: "Chadha INC",
      FileDescription: pkg.description,
      ProductName: appInfo.productName,
      InternalName: appInfo.productName,
      OriginalFilename: `${appInfo.productFilename}.exe`,
      LegalCopyright: `Copyright \u00a9 ${new Date().getFullYear()} Chadha INC`,
    },
  });

  console.log(`[afterPack] icon + version metadata applied to ${path.basename(exePath)}`);
};
