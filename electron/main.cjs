"use strict";

const { app, BrowserWindow, Menu, dialog, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { createLocalServer } = require("./localServer.cjs");

const DEFAULT_PORT = Number(process.env.ERP_PORT || 4317);
const HOST = "0.0.0.0";

let mainWindow = null;
let localServer = null;
let listeningPort = DEFAULT_PORT;

function distDir() {
  // Packaged: extraResources put the build beside the app. Dev: repo ./dist
  const packaged = path.join(process.resourcesPath || "", "app");
  if (app.isPackaged && fs.existsSync(path.join(packaged, "index.html"))) return packaged;
  return path.join(__dirname, "..", "dist");
}

/** One workspace file per user, independent of where the app is installed. */
function dataDir() {
  const dir = path.join(app.getPath("userData"), "workspace");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * On the very first launch, adopt the workspace that shipped with the build so
 * the catalogue carries over instead of starting from demo data. Runs once: a
 * marker file stops it from resurrecting a workspace the user later cleared.
 */
function seedWorkspaceOnce() {
  const dir = dataDir();
  const stateTarget = path.join(dir, "local-state.json");
  const marker = path.join(dir, ".seeded-from-bundle");

  if (fs.existsSync(marker)) return;

  // Anything already saved wins; just remember that the decision was made.
  if (fs.existsSync(stateTarget)) {
    fs.writeFileSync(marker, new Date().toISOString(), "utf8");
    return;
  }

  const seedDir = app.isPackaged
    ? path.join(process.resourcesPath, "seed")
    : path.join(__dirname, "..", "data");
  const seedState = path.join(seedDir, "local-state.json");

  if (!fs.existsSync(seedState)) return;

  fs.mkdirSync(dir, { recursive: true });
  fs.copyFileSync(seedState, stateTarget);

  const seedPhotos = path.join(seedDir, "product-photos");
  let photos = 0;
  if (fs.existsSync(seedPhotos)) {
    const photoTarget = path.join(dir, "product-photos");
    fs.mkdirSync(photoTarget, { recursive: true });
    for (const name of fs.readdirSync(seedPhotos)) {
      const source = path.join(seedPhotos, name);
      if (!fs.statSync(source).isFile()) continue;
      const dest = path.join(photoTarget, name);
      if (!fs.existsSync(dest)) {
        fs.copyFileSync(source, dest);
        photos += 1;
      }
    }
  }

  fs.writeFileSync(marker, new Date().toISOString(), "utf8");
  console.log(`[erp] first launch: carried over the bundled workspace and ${photos} photo(s)`);
}

function appUrl(port = listeningPort) {
  return `http://127.0.0.1:${port}/`;
}

async function startServer() {
  localServer = createLocalServer({ distDir: distDir(), dataDir: dataDir() });

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const port = DEFAULT_PORT + attempt;
    try {
      await localServer.listen({ port, host: HOST });
      listeningPort = port;
      return;
    } catch (error) {
      if (error && error.code === "EADDRINUSE") continue;
      throw error;
    }
  }

  throw new Error(`No free port between ${DEFAULT_PORT} and ${DEFAULT_PORT + 19}.`);
}

function lanUrls() {
  const addresses = localServer ? localServer.lanAddresses() : [];
  return addresses.map((address) => `http://${address}:${listeningPort}/`);
}

function buildMenu() {
  const { clipboard } = require("electron");
  const urls = lanUrls();

  const copyItem = (url) => ({
    label: `Copy address for other devices (${url})`,
    click: () => clipboard.writeText(url),
  });

  const networkItems =
    urls.length === 0
      ? [{ label: "No network address found", enabled: false }]
      : urls.map(copyItem);

  return Menu.buildFromTemplate([
    {
      label: "Workspace",
      submenu: [
        {
          label: "Open in browser",
          click: () => void shell.openExternal(appUrl()),
        },
        ...networkItems,
        { type: "separator" },
        {
          label: "Open data folder",
          click: () => void shell.openPath(dataDir()),
        },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
  ]);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    backgroundColor: "#eef1f2",
    title: "Chadha INC ERP",
    autoHideMenuBar: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(appUrl());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  // External links (none today) should not replace the app window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
}

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      seedWorkspaceOnce();
      await startServer();
    } catch (error) {
      dialog.showErrorBox(
        "Chadha INC ERP could not start",
        `The local server failed to start:\n\n${error instanceof Error ? error.message : String(error)}`,
      );
      app.quit();
      return;
    }

    Menu.setApplicationMenu(buildMenu());
    createWindow();

    console.log(`[erp] local:  ${appUrl()}`);
    for (const url of lanUrls()) console.log(`[erp] other devices on this network: ${url}`);

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on("window-all-closed", () => {
    app.quit();
  });

  app.on("before-quit", () => {
    if (localServer) void localServer.close();
  });
}
