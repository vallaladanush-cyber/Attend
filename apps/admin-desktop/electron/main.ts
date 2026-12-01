import { app, BrowserWindow, nativeImage } from 'electron';
import path from 'path';
import fs from 'fs';

app.setName('Attend');
app.setAppUserModelId('com.attend.admin');

function getIconPath(): string | undefined {
  const candidates = [
    path.join(__dirname, '../build/icon.png'),
    path.join(process.resourcesPath, 'icon.png'),
  ];
  return candidates.find((file) => fs.existsSync(file));
}

function createWindow() {
  const iconPath = getIconPath();
  const icon = iconPath ? nativeImage.createFromPath(iconPath) : undefined;

  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: 'Attend',
    icon,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
    },
  });

  win.setTitle('Attend');
  if (process.platform === 'darwin' && icon && !icon.isEmpty() && app.dock) {
    app.dock.setIcon(icon);
  }

  if (process.env.NODE_ENV === 'development') {
    win.loadURL('http://localhost:5173');
    win.webContents.openDevTools();
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
