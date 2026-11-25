const { app, BrowserWindow, dialog } = require('electron');
const { spawn, execFile } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

// Keep ASTA Desktop away from the common Vite/API ports used by other projects.
const FRONTEND_PORT = 18761;
const BACKEND_PORT = 18762;
const STARTUP_TIMEOUT_MS = 120_000;
const MOBILE_SYNC_RETRY_MS = 30_000;
const MOBILE_SYNC_NETWORK_CHECK_MS = 15_000;
const owns = { backend: false, frontend: false };
let backendProcess = null;
let frontendProcess = null;
let mobileSyncProcess = null;
let mobileSyncRetryTimer = null;
let mobileSyncMonitorTimer = null;
let mobileSyncMonitorBusy = false;
let staticServer = null;
let mainWindow = null;
let quitting = false;
let launchCancelled = false;

const isDev = !app.isPackaged;

function getDefaultProjectRoot() {
  return process.env.ASTA_HOME || (isDev
    ? path.resolve(__dirname, '..', '..')
    : 'C:\\Asta');
}

function hasProjectFiles(root) {
  return fs.existsSync(path.join(root, 'backend', 'app', 'main.py'))
    && fs.existsSync(path.join(root, 'venv', 'Scripts', 'python.exe'))
    && fs.existsSync(path.join(root, '.env'));
}

async function chooseProjectRoot(initialPath) {
  if (hasProjectFiles(initialPath)) return initialPath;

  const result = await dialog.showOpenDialog({
    title: 'Select your ASTA project folder',
    message: 'Choose the folder containing backend, venv, and .env.',
    defaultPath: fs.existsSync(initialPath) ? initialPath : app.getPath('documents'),
    properties: ['openDirectory'],
  });

  if (result.canceled || !result.filePaths[0]) return null;
  return hasProjectFiles(result.filePaths[0]) ? result.filePaths[0] : null;
}

function showStartupScreen() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1000,
    minHeight: 680,
    show: false,
    icon: path.join(__dirname, '..', 'assets', 'asta.ico'),
    backgroundColor: '#050816',
    title: 'ASTA',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });

  const splash = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ASTA</title><style>
    *{box-sizing:border-box}body{margin:0;height:100vh;display:grid;place-items:center;background:#050816;color:#f8fafc;font-family:Segoe UI,Arial,sans-serif}
    main{text-align:center} .mark{width:58px;height:58px;margin:auto auto 18px;border-radius:18px;display:grid;place-items:center;background:linear-gradient(135deg,#7047ff,#4625d8);font-size:30px;font-weight:800;box-shadow:0 12px 36px #4c35dd55}
    h1{font-size:20px;margin:0 0 8px;letter-spacing:2px}p{font-size:13px;color:#97a3bd;margin:0}.spin{width:18px;height:18px;border:2px solid #343b55;border-top-color:#8b7aff;border-radius:50%;margin:20px auto 0;animation:r .8s linear infinite}@keyframes r{to{transform:rotate(360deg)}}
  </style></head><body><main><div class="mark">✦</div><h1>ASTA</h1><p>Starting your personal assistant…</p><div class="spin"></div></main></body></html>`;
  void mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(splash)}`);

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith('data:text/html')) return;
    try {
      const target = new URL(url);
      if (target.protocol === 'http:' && target.hostname === 'localhost' && Number(target.port) === FRONTEND_PORT) return;
    } catch {
      // Malformed and non-HTTP navigation is blocked below.
    }
    event.preventDefault();
  });

  mainWindow.once('ready-to-show', () => mainWindow && mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
    launchCancelled = true;
    app.quit();
  });
}

function isAstaService(payload) {
  return payload && payload.application === 'ASTA' && payload.status === 'Running';
}

async function requestJson(url, timeoutMs = 2000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function waitForAstaBackend(child, timeoutMs = STARTUP_TIMEOUT_MS) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (child && child.exitCode !== null) {
      throw new Error(`The backend stopped during startup (exit code ${child.exitCode}).`);
    }
    const body = await requestJson(`http://localhost:${BACKEND_PORT}/`);
    if (isAstaService(body)) return;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('The backend did not become ready within two minutes. Check PostgreSQL and the backend setup.');
}

function startBackend(projectRoot) {
  return new Promise((resolve, reject) => {
    const python = path.join(projectRoot, 'venv', 'Scripts', 'python.exe');
    const backendDirectory = path.join(projectRoot, 'backend');
    const child = spawn(python, [
      '-m', 'uvicorn', 'app.main:app',
      '--host', '127.0.0.1',
      '--port', String(BACKEND_PORT),
    ], {
      cwd: backendDirectory,
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
      windowsHide: true,
      stdio: 'ignore',
    });

    backendProcess = child;
    owns.backend = true;
    child.once('error', reject);
    child.once('spawn', resolve);
  });
}

function startVite(projectRoot) {
  return new Promise((resolve, reject) => {
    const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const child = spawn(npmCommand, [
      'run', 'dev', '--',
      '--host', 'localhost',
      '--port', String(FRONTEND_PORT),
      '--strictPort',
    ], {
      cwd: path.join(projectRoot, 'frontend'),
      env: { ...process.env, VITE_API_BASE_URL: `http://localhost:${BACKEND_PORT}` },
      windowsHide: true,
      shell: process.platform === 'win32',
      stdio: 'ignore',
    });

    frontendProcess = child;
    owns.frontend = true;
    child.once('error', reject);
    child.once('spawn', resolve);
  });
}

function contentType(filePath) {
  switch (path.extname(filePath).toLowerCase()) {
    case '.html': return 'text/html; charset=utf-8';
    case '.js': case '.mjs': return 'text/javascript; charset=utf-8';
    case '.css': return 'text/css; charset=utf-8';
    case '.svg': return 'image/svg+xml';
    case '.png': return 'image/png';
    case '.jpg': case '.jpeg': return 'image/jpeg';
    case '.webp': return 'image/webp';
    case '.woff': return 'font/woff';
    case '.woff2': return 'font/woff2';
    case '.json': return 'application/json; charset=utf-8';
    default: return 'application/octet-stream';
  }
}

function startPackagedFrontend() {
  const frontendRoot = path.join(process.resourcesPath, 'frontend');
  const indexPath = path.join(frontendRoot, 'index.html');
  if (!fs.existsSync(indexPath)) throw new Error('The packaged frontend is missing. Rebuild the ASTA desktop package.');

  staticServer = http.createServer((request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405).end();
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url, `http://localhost:${FRONTEND_PORT}`).pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }

    const relativePath = pathname.replace(/^\/+/, '');
    const candidate = path.resolve(frontendRoot, relativePath || 'index.html');
    const relativeToRoot = path.relative(frontendRoot, candidate);
    const isInsideRoot = relativeToRoot === '' || (!relativeToRoot.startsWith('..') && !path.isAbsolute(relativeToRoot));
    const filePath = isInsideRoot && fs.existsSync(candidate) && fs.statSync(candidate).isFile()
      ? candidate
      : indexPath;

    response.writeHead(200, {
      'Content-Type': contentType(filePath),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': filePath === indexPath ? 'no-cache' : 'public, max-age=31536000, immutable',
    });
    if (request.method === 'HEAD') response.end();
    else fs.createReadStream(filePath).pipe(response);
  });

  return new Promise((resolve, reject) => {
    staticServer.once('error', reject);
    staticServer.listen(FRONTEND_PORT, '127.0.0.1', resolve);
  });
}

async function waitForFrontend(timeoutMs = 30_000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (frontendProcess && frontendProcess.exitCode !== null) {
      throw new Error(`The frontend stopped during startup (exit code ${frontendProcess.exitCode}).`);
    }
    try {
      const response = await fetch(`http://localhost:${FRONTEND_PORT}/`, { signal: AbortSignal.timeout(2000) });
      const html = await response.text();
      if (response.ok && html.includes('<div id="root">')) return;
    } catch {
      // Vite is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('The frontend did not become ready. Check that its dependencies are installed.');
}

function stopChildTree(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  if (process.platform === 'win32') {
    execFile('taskkill.exe', ['/pid', String(child.pid), '/t', '/f'], () => {});
  } else {
    child.kill('SIGTERM');
  }
}

function trustedWifiMatches(projectRoot, callback) {
  const trustedPath = path.join(projectRoot, 'certs', 'asta-mobile-trusted-wifi.txt');
  let trustedName;
  try {
    trustedName = fs.readFileSync(trustedPath, 'utf8').trim();
  } catch {
    callback(false);
    return;
  }
  if (!trustedName) {
    callback(false);
    return;
  }

  const escapedName = trustedName.replace(/'/g, "''");
  const command = `$p=Get-NetConnectionProfile -InterfaceAlias 'Wi-Fi' -ErrorAction SilentlyContinue; if ($p -and $p.Name -ceq '${escapedName}') { exit 0 } else { exit 1 }`;
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { windowsHide: true }, (error) => {
    callback(!error);
  });
}

function scheduleMobileSyncRetry(projectRoot, delayMs = MOBILE_SYNC_RETRY_MS) {
  if (quitting || mobileSyncRetryTimer) return;
  mobileSyncRetryTimer = setTimeout(() => {
    mobileSyncRetryTimer = null;
    startMobileSync(projectRoot);
  }, delayMs);
}

function startMobileSync(projectRoot) {
  if (quitting || mobileSyncProcess) return;
  const scriptPath = path.join(projectRoot, 'scripts', 'start_asta_mobile_sync.ps1');
  if (!fs.existsSync(scriptPath)) return;

  const logDirectory = path.join(app.getPath('userData'), 'logs');
  fs.mkdirSync(logDirectory, { recursive: true });
  const logPath = path.join(logDirectory, 'mobile-sync.log');
  const logFd = fs.openSync(logPath, 'a');
  let child;
  try {
    child = spawn('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', scriptPath,
      '-ProjectRoot', projectRoot,
    ], {
      cwd: projectRoot,
      windowsHide: true,
      stdio: ['ignore', logFd, logFd],
    });
  } catch (error) {
    fs.closeSync(logFd);
    console.error('Could not start ASTA mobile sync:', error);
    scheduleMobileSyncRetry(projectRoot);
    return;
  }
  fs.closeSync(logFd);
  mobileSyncProcess = child;
  child.once('error', (error) => {
    if (mobileSyncProcess !== child) return;
    mobileSyncProcess = null;
    console.error('ASTA mobile sync process failed:', error);
    scheduleMobileSyncRetry(projectRoot);
  });
  child.once('exit', () => {
    if (mobileSyncProcess !== child) return;
    mobileSyncProcess = null;
    scheduleMobileSyncRetry(projectRoot);
  });

  if (!mobileSyncMonitorTimer) {
    mobileSyncMonitorTimer = setInterval(() => {
      if (!mobileSyncProcess || mobileSyncMonitorBusy || quitting) return;
      mobileSyncMonitorBusy = true;
      trustedWifiMatches(projectRoot, (matches) => {
        mobileSyncMonitorBusy = false;
        if (!matches && mobileSyncProcess) stopChildTree(mobileSyncProcess);
      });
    }, MOBILE_SYNC_NETWORK_CHECK_MS);
  }
}

function stopServices() {
  if (mobileSyncRetryTimer) {
    clearTimeout(mobileSyncRetryTimer);
    mobileSyncRetryTimer = null;
  }
  if (mobileSyncMonitorTimer) {
    clearInterval(mobileSyncMonitorTimer);
    mobileSyncMonitorTimer = null;
  }
  if (mobileSyncProcess) stopChildTree(mobileSyncProcess);
  mobileSyncProcess = null;
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
  if (owns.frontend) stopChildTree(frontendProcess);
  if (owns.backend) stopChildTree(backendProcess);
  frontendProcess = null;
  backendProcess = null;
}

function explainStartupError(error) {
  const detail = error instanceof Error ? error.message : 'Unknown startup error.';
  return `ASTA could not finish starting.\n\n${detail}\n\nConfirm PostgreSQL is running and that the selected ASTA folder contains its .env file and venv.`;
}

async function startApp() {
  const defaultRoot = getDefaultProjectRoot();
  const projectRoot = await chooseProjectRoot(defaultRoot);
  if (!projectRoot) {
    await dialog.showMessageBox({
      type: 'error',
      title: 'ASTA project not found',
      message: 'Select the ASTA project folder to start the backend.',
    });
    app.quit();
    return;
  }

  showStartupScreen();

  try {
    const existingBackend = await requestJson(`http://localhost:${BACKEND_PORT}/`);
    if (isAstaService(existingBackend)) {
      owns.backend = false;
    } else {
      await startBackend(projectRoot);
      await waitForAstaBackend(backendProcess);
    }
    if (launchCancelled) return;

    // Mobile sync is optional. Its launcher verifies the explicitly trusted Wi-Fi
    // and its local-only firewall rule; the desktop UI remains available if it fails.
    startMobileSync(projectRoot);

    if (isDev) {
      await startVite(projectRoot);
    } else {
      await startPackagedFrontend();
    }
    await waitForFrontend();
    if (launchCancelled) return;

    if (mainWindow) {
      await mainWindow.loadURL(`http://localhost:${FRONTEND_PORT}`);
      mainWindow.setTitle('ASTA');
      mainWindow.show();
    }
  } catch (error) {
    stopServices();
    await dialog.showMessageBox({
      type: 'error',
      title: 'ASTA startup failed',
      message: explainStartupError(error),
    });
    app.quit();
  }
}

const hasSingleInstance = app.requestSingleInstanceLock();
if (!hasSingleInstance) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.asta.desktop');
    void startApp();
  });
}

app.on('before-quit', () => {
  if (quitting) return;
  quitting = true;
  launchCancelled = true;
  stopServices();
});
