/**
 * TuneBox as a Windows app: the finished website in a window of its own.
 *
 * The pages come from inside the app but keep the address http://localhost:5173. YouTube's player
 * needs a real web address, and the YouTube key only works from this one. Nothing is opened on the
 * network: requests to that address are answered here, before they would leave the app.
 */
const { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, net, protocol, screen, session, shell, Tray } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const HOME = 'http://localhost:5173';
const WEB = path.join(__dirname, 'web');
const BLACK = '#000000';
const ICON = path.join(__dirname, 'build', 'icon.ico');
const SMALLEST = [420, 560];
/** The small window in the corner: a video, the player bar and a strip to move it by */
const MINI = { width: 400, height: 356, gap: 16 };
const MINUTE = 60000;
/** Crashes within a minute before TuneBox asks what to do, in place of starting over again and again */
const MANY_CRASHES = 3;

/** Room for Windows' own buttons at the top right, and a header to move the window by */
const WINDOW_CSS = `
  .top-nav { -webkit-app-region: drag; padding-right: 152px !important; }
  .top-nav :is(button, a, input, form, .alerts-pop, .account-menu) { -webkit-app-region: no-drag; }
  .fs-top { -webkit-app-region: drag; padding-right: 116px; }
  .fs-top button { -webkit-app-region: no-drag; }
  /* In a small window the search box needs the whole width, so Windows' buttons get a line of their own */
  @media (max-width: 860px) {
    :root { --nav-height: 108px !important; }
    .top-nav { padding: 36px 12px 0 !important; }
  }
  @media (max-width: 640px) {
    :root { --nav-height: 98px !important; }
  }
`;

app.setAppUserModelId('com.tunebox.player');
// Music starts from TuneBox's own buttons, not always from a click inside YouTube's player
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Measured: graphics memory at its highest went from about 1000 MB to 560 MB, and scrolling stayed as smooth
app.commandLine.appendSwitch('disable-gpu-rasterization');

let win = null;
let tray = null;
let quitting = false;
/** What the page last said it is doing */
let status = { playing: false, video: false, title: '', artist: '', background: true };
/** Where the window was before it became the small one; null while it is its normal self */
let before = null;
const placeFile = () => path.join(app.getPath('userData'), 'window.json');

function readPlace() {
  try {
    const { width, height, x, y, maximized, told } = JSON.parse(fs.readFileSync(placeFile(), 'utf8'));
    // The screen it was on may be gone
    const isOnScreen = screen.getAllDisplays().some(({ workArea: a }) => x + 100 < a.x + a.width && x + width > a.x + 100 && y >= a.y - 20 && y + 40 < a.y + a.height);
    return { width, height, maximized, told, ...(isOnScreen ? { x, y } : {}) };
  } catch {
    return { width: 1440, height: 900, maximized: true };
  }
}
let told = false;
function savePlace() {
  if (!win || win.isDestroyed()) return;
  const { bounds, maximized } = before ?? { bounds: win.getNormalBounds(), maximized: win.isMaximized() };
  try {
    fs.writeFileSync(placeFile(), JSON.stringify({ ...bounds, maximized, told }));
  } catch {
    // It opens in the usual place next time
  }
}

const say = (channel, value) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, value);
};

/* ---------- Playing on after the window is closed ---------- */

/** YouTube's rules: its video stays on screen while it plays. So the window shrinks to a corner and stays on top. */
function enterMini() {
  if (before || !win) return;
  before = { bounds: win.getNormalBounds(), maximized: win.isMaximized() };
  if (win.isFullScreen()) win.setFullScreen(false);
  if (win.isMaximized()) win.unmaximize();
  const { x, y, width, height } = screen.getDisplayMatching(before.bounds).workArea;
  win.setMinimumSize(320, 300);
  win.setBounds({ width: MINI.width, height: MINI.height, x: x + width - MINI.width - MINI.gap, y: y + height - MINI.height - MINI.gap });
  win.setAlwaysOnTop(true);
  say('mini', true);
  win.showInactive();
}
function leaveMini() {
  if (!before) return;
  const { bounds, maximized } = before;
  before = null;
  win.setAlwaysOnTop(false);
  // Its Maximize button was pressed: the normal size has to be put back first
  const wasMaximized = win.isMaximized();
  if (wasMaximized) win.unmaximize();
  win.setBounds(bounds);
  win.setMinimumSize(...SMALLEST);
  if (maximized || wasMaximized) win.maximize();
  say('mini', false);
}
function bringBack() {
  if (!win) return;
  leaveMini();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function drawTray() {
  if (!tray) return;
  const song = status.title && `${status.title}, ${status.artist}`;
  tray.setToolTip((song || 'TuneBox').slice(0, 120));
  const has = Boolean(status.title);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      ...(has ? [{ label: song.replace(/&/g, '&&').slice(0, 60), enabled: false }, { type: 'separator' }] : []),
      { label: status.playing ? 'Pause' : 'Play', enabled: has, click: () => say('command', 'toggle') },
      { label: 'Next', enabled: has, click: () => say('command', 'next') },
      { label: 'Previous', enabled: has, click: () => say('command', 'previous') },
      { type: 'separator' },
      { label: 'Open TuneBox', click: bringBack },
      { label: 'Quit TuneBox', click: () => app.quit() },
    ])
  );
}

/** Previous, play and next under TuneBox's picture on the taskbar */
const picture = (name) => nativeImage.createFromPath(path.join(__dirname, 'build', `${name}.png`));
function drawTaskbar() {
  if (!win || win.isDestroyed()) return;
  // Usable without a flag: Electron 45 turns down the flag 'enabled', and then nothing changes
  const flags = status.title ? undefined : ['disabled'];
  win.setThumbarButtons([
    { tooltip: 'Previous', icon: picture('previous'), flags, click: () => say('command', 'previous') },
    { tooltip: status.playing ? 'Pause' : 'Play', icon: picture(status.playing ? 'pause' : 'play'), flags, click: () => say('command', 'toggle') },
    { tooltip: 'Next', icon: picture('next'), flags, click: () => say('command', 'next') },
  ]);
}

function onClose(event) {
  const playsOn = !quitting && !before && status.playing && status.background;
  if (!playsOn) return savePlace();
  event.preventDefault();
  if (status.video) return enterMini();
  savePlace();
  win.hide();
  if (told) return;
  told = true;
  tray.displayBalloon({ title: 'TuneBox is still playing', content: 'Open or quit it from its icon near the clock.', icon: ICON, iconType: 'custom' });
}

/** Only TuneBox's own page is listened to */
const hear = (channel, run) =>
  ipcMain.on(channel, (event, value) => {
    if (win && event.sender === win.webContents && event.senderFrame?.origin === HOME) run(value);
  });
hear('open', bringBack);
hear('status', (now) => {
  status = {
    playing: Boolean(now?.playing), video: Boolean(now?.video), background: Boolean(now?.background),
    title: String(now?.title ?? ''), artist: String(now?.artist ?? ''),
  };
  drawTray();
  drawTaskbar();
  // The next song is a video while the window is hidden
  if (status.playing && status.video && !win.isVisible() && opened) enterMini();
});

/* ---------- After a crash ---------- */
let opened = false;
let crashes = [];
let playAgain = false;
hear('ready', () => {
  if (before) say('mini', true);
  if (playAgain) say('command', 'play');
  playAgain = false;
});
async function recover() {
  playAgain ||= status.playing;
  crashes = [...crashes.filter((at) => Date.now() - at < MINUTE), Date.now()];
  if (crashes.length > MANY_CRASHES) {
    crashes = [];
    playAgain = false;
    const { response } = await dialog.showMessageBox({ type: 'error', title: 'TuneBox', message: 'TuneBox keeps stopping', detail: 'Your songs and playlists are safe.', buttons: ['Start again', 'Quit'], cancelId: 1, noLink: true });
    if (response === 1) return app.quit();
  }
  if (win && !win.isDestroyed()) win.webContents.reload();
}
function watchForTrouble(page) {
  page.on('render-process-gone', (_event, { reason }) => {
    if (!quitting && reason !== 'clean-exit') setTimeout(recover, 300);
  });
  let asking = null;
  page.on('unresponsive', async () => {
    if (asking) return;
    asking = new AbortController();
    const { signal } = asking;
    const { response } = await dialog.showMessageBox(win, { type: 'warning', title: 'TuneBox', message: "TuneBox isn't answering", buttons: ['Wait', 'Restart it'], cancelId: 0, noLink: true, signal });
    asking = null;
    if (response === 1 && !signal.aborted) page.forcefullyCrashRenderer();
  });
  page.on('responsive', () => asking?.abort());
}

/** A file of the website, or the start page for anything unknown */
function serve(request) {
  const url = new URL(request.url);
  if (url.origin !== HOME) return net.fetch(request, { bypassCustomProtocolHandlers: true });
  const wanted = path.normalize(path.join(WEB, decodeURIComponent(url.pathname)));
  const isInside = wanted.startsWith(WEB + path.sep);
  const file = isInside && fs.existsSync(wanted) && fs.statSync(wanted).isFile() ? wanted : path.join(WEB, 'index.html');
  return net.fetch(pathToFileURL(file).href);
}

const openOutside = (address) => {
  if (/^https?:\/\//.test(address)) void shell.openExternal(address);
};

function open() {
  const { maximized, told: wasTold, ...place } = readPlace();
  told = Boolean(wasTold);
  win = new BrowserWindow({
    ...place,
    minWidth: SMALLEST[0],
    minHeight: SMALLEST[1],
    show: false,
    backgroundColor: BLACK,
    title: 'TuneBox',
    icon: ICON,
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: BLACK, symbolColor: '#ffffff', height: 40 },
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  });
  win.once('ready-to-show', () => {
    if (maximized) win.maximize();
    win.show();
    opened = true;
  });
  win.on('close', onClose);
  // Windows forgets the taskbar buttons while the window is hidden
  win.on('show', drawTaskbar);
  win.on('maximize', leaveMini);
  win.on('closed', () => {
    win = null;
  });
  const page = win.webContents;
  watchForTrouble(page);
  page.on('dom-ready', () => void page.insertCSS(WINDOW_CSS));
  // Links to Audius, YouTube and the rest open in the normal browser
  page.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  page.on('will-navigate', (event, url) => {
    if (new URL(url).origin === HOME) return;
    event.preventDefault();
    openOutside(url);
  });
  void win.loadURL(`${HOME}/`);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  // Opened a second time: bring the first one forward
  app.on('second-instance', bringBack);
  app.on('before-quit', () => {
    quitting = true;
  });
  app.whenReady().then(() => {
    protocol.handle('http', serve);
    const ours = new Set(['notifications', 'fullscreen', 'clipboard-sanitized-write']);
    session.defaultSession.setPermissionRequestHandler((contents, permission, answer, details) => {
      answer(ours.has(permission) && (details.requestingUrl ?? contents.getURL()).startsWith(HOME));
    });
    // Not shown, but its keys work: reload, zoom and full screen
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { role: 'editMenu' },
        { label: 'View', submenu: [{ role: 'reload' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomIn', accelerator: 'CmdOrCtrl+=' }, { role: 'zoomOut' }, { role: 'togglefullscreen' }] },
      ])
    );
    open();
    tray = new Tray(ICON);
    tray.on('click', bringBack);
    drawTray();
  });
  app.on('window-all-closed', () => app.quit());
}
