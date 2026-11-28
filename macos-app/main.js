const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');
const http = require('http');

app.setName('Alborz IPTV');

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

let mainWindow = null;
let serverProcess = null;
let serverPort = 3000;

function startServer(callback) {
  // Check if port 3000 is available, otherwise use dynamic port
  const tester = http.createServer()
    .once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        serverPort = 34567; // fallback port
        startInternalServer(serverPort, callback);
      } else {
        startInternalServer(3000, callback);
      }
    })
    .once('listening', () => {
      tester.close(() => {
        serverPort = 3000;
        startInternalServer(3000, callback);
      });
    })
    .listen(3000, '127.0.0.1');
}

function startInternalServer(port, callback) {
  process.env.PORT = port.toString();
  try {
    const userData = app.getPath('userData');
    process.env.USER_DATA_DIR = userData;
    process.env.CACHE_DIR = path.join(userData, 'cache');
  } catch (e) {
    process.env.CACHE_DIR = path.join(__dirname, 'web', '.cache');
  }
  const webDir = path.join(__dirname, 'web');
  
  try {
    process.chdir(webDir);
  } catch (e) {}

  try {
    require(path.join(webDir, 'server.js'));
    console.log(`[Alborz IPTV] Internal proxy server listening on port ${port}`);
    setTimeout(callback, 300);
  } catch (err) {
    console.error('[Alborz IPTV] Failed to start internal proxy server:', err);
    callback();
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 1024,
    minHeight: 640,
    title: 'Alborz IPTV',
    icon: path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.icns'),
    backgroundColor: '#090d16',
    titleBarStyle: 'default',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false
    }
  });

  const appUrl = `http://127.0.0.1:${serverPort}/`;
  mainWindow.loadURL(appUrl);

  mainWindow.webContents.on('console-message', (event, level, message, line, sourceId) => {
    console.log(`[Renderer Console] ${message} (${sourceId}:${line})`);
  });

  mainWindow.webContents.on('context-menu', (event, params) => {
    const { isEditable, selectionText } = params;
    if (isEditable) {
      const editMenu = Menu.buildFromTemplate([
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'pasteAndMatchStyle' },
        { role: 'delete' },
        { type: 'separator' },
        { role: 'selectAll' }
      ]);
      editMenu.popup({ window: mainWindow });
    } else if (selectionText && selectionText.trim() !== '') {
      const copyMenu = Menu.buildFromTemplate([
        { role: 'copy' },
        { type: 'separator' },
        { role: 'selectAll' }
      ]);
      copyMenu.popup({ window: mainWindow });
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  createMenu();
}

function createMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    }] : []),
    {
      label: 'File',
      submenu: [
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        ...(isMac ? [
          { role: 'pasteAndMatchStyle' },
          { role: 'delete' },
          { role: 'selectAll' },
          { type: 'separator' },
          {
            label: 'Speech',
            submenu: [
              { role: 'startSpeaking' },
              { role: 'stopSpeaking' }
            ]
          }
        ] : [
          { role: 'delete' },
          { type: 'separator' },
          { role: 'selectAll' }
        ])
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        ...(isMac ? [
          { type: 'separator' },
          { role: 'front' },
          { type: 'separator' },
          { role: 'window' }
        ] : [
          { role: 'close' }
        ])
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

app.whenReady().then(() => {
  startServer(() => {
    createWindow();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', () => {
  if (serverProcess) {
    try { serverProcess.kill(); } catch (e) {}
  }
});
