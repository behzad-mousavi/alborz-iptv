const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');
const http = require('http');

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
  // Set working directory to web folder so all caches and assets resolve properly
  const webDir = path.join(__dirname, 'web');
  
  // Require and start the server script
  try {
    process.chdir(webDir);
    require(path.join(webDir, 'server.js'));
    console.log(`[IPTV macOS] Internal proxy server listening on port ${port}`);
    setTimeout(callback, 300);
  } catch (err) {
    console.error('[IPTV macOS] Failed to start internal proxy server:', err);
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
    icon: path.join(__dirname, 'icon.icns'),
    backgroundColor: '#090d16',
    titleBarStyle: 'default',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: true
    }
  });

  const appUrl = `http://127.0.0.1:${serverPort}/`;
  mainWindow.loadURL(appUrl);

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
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (serverProcess) {
    try { serverProcess.kill(); } catch (e) {}
  }
});
