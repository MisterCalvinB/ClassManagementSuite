/**
 * Class Management Tools — Desktop Annotation Overlay & Screen Region Capture IPC
 * Provides a transparent always-on-top desktop annotation window and a
 * full-resolution screen region cropper that sends WebP captures to the Board.
 */
function registerDesktopOverlayIpc(ctx) {
  const {
    BrowserWindow,
    desktopCapturer,
    ipcMain,
    screen,
    path,
    ROOT_DIR
  } = ctx;

  let overlayWindow = null;
  let overlayReturnWindow = null;
  let overlayMinimizedReturn = false;
  let cropperWindow = null;
  let cropperTargetWindow = null;
  let pendingCropPayload = null;

  function _delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function _restoreReturnWindow() {
    if (overlayReturnWindow && !overlayReturnWindow.isDestroyed()) {
      if (overlayMinimizedReturn && overlayReturnWindow.isMinimized()) {
        overlayReturnWindow.restore();
      }
      if (!overlayReturnWindow.isVisible()) {
        overlayReturnWindow.show();
      }
      overlayReturnWindow.focus();
    }
    overlayMinimizedReturn = false;
  }

  function _restoreCropperTargetWindow() {
    if (cropperTargetWindow && !cropperTargetWindow.isDestroyed()) {
      if (cropperTargetWindow.isMinimized()) {
        cropperTargetWindow.restore();
      }
      if (!cropperTargetWindow.isVisible()) {
        cropperTargetWindow.show();
      }
      cropperTargetWindow.focus();
    }
  }

  ipcMain.handle('app:open-desktop-overlay', async (event, request = {}) => {
    try {
      const senderWin = BrowserWindow.fromWebContents(event.sender);
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.show();
        overlayWindow.focus();
        return { ok: true, alreadyOpen: true };
      }

      overlayReturnWindow = (senderWin && !senderWin.isDestroyed()) ? senderWin : null;
      const display = overlayReturnWindow
        ? screen.getDisplayMatching(overlayReturnWindow.getBounds())
        : screen.getPrimaryDisplay();
      const area = display.workArea || display.bounds;

      overlayWindow = new BrowserWindow({
        x: area.x,
        y: area.y,
        width: area.width,
        height: area.height,
        transparent: true,
        frame: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        hasShadow: false,
        resizable: false,
        movable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        backgroundColor: '#00000000',
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
          preload: path.join(ROOT_DIR, 'electron-preload.js')
        }
      });

      try {
        overlayWindow.setAlwaysOnTop(true, 'screen-saver');
      } catch (_) {
        overlayWindow.setAlwaysOnTop(true);
      }
      try {
        overlayWindow.setBounds(area);
      } catch (_) {}

      overlayWindow.on('closed', () => {
        overlayWindow = null;
        _restoreReturnWindow();
        overlayReturnWindow = null;
      });

      await overlayWindow.loadFile(path.join(ROOT_DIR, 'pages', 'board-overlay.html'));

      if (overlayReturnWindow && !overlayReturnWindow.isDestroyed() && request.minimizeBoard !== false) {
        overlayMinimizedReturn = true;
        overlayReturnWindow.minimize();
      } else {
        overlayMinimizedReturn = false;
      }

      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('app:close-desktop-overlay', async () => {
    try {
      if (overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.close();
      } else {
        _restoreReturnWindow();
        overlayReturnWindow = null;
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('app:set-overlay-passthrough', async (_event, request = {}) => {
    try {
      if (!overlayWindow || overlayWindow.isDestroyed()) {
        return { ok: false, error: 'Overlay window is not open.' };
      }
      const ignore = typeof request === 'boolean' ? request : Boolean(request && request.ignore);
      overlayWindow.setIgnoreMouseEvents(ignore, { forward: true });
      return { ok: true, ignore };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('app:start-screen-region-capture', async (event, request = {}) => {
    try {
      if (cropperWindow && !cropperWindow.isDestroyed()) {
        cropperWindow.focus();
        return { ok: true, alreadyOpen: true };
      }

      const senderWin = BrowserWindow.fromWebContents(event.sender);
      const fromOverlay = Boolean(request && request.fromOverlay);
      cropperTargetWindow = fromOverlay
        ? (overlayReturnWindow && !overlayReturnWindow.isDestroyed() ? overlayReturnWindow : senderWin)
        : senderWin;

      const refWin = (senderWin && !senderWin.isDestroyed()) ? senderWin : null;
      const refDisplay = refWin
        ? screen.getDisplayMatching(refWin.getBounds())
        : screen.getPrimaryDisplay();
      const requestedSourceId = (request && typeof request.sourceId === 'string') ? request.sourceId.trim() : '';
      const isWindowSource = requestedSourceId.startsWith('window:');

      let targetDisplay = refDisplay;
      let shouldHideBoard = !fromOverlay && !isWindowSource && refWin && !refWin.isDestroyed() && request.hideBoard !== false;
      let matched = null;

      if (isWindowSource) {
        const winSources = await desktopCapturer.getSources({
          types: ['window'],
          thumbnailSize: { width: 2560, height: 1440 }
        });
        matched = winSources.find((s) => s.id === requestedSourceId) || null;
        if (!matched || !matched.thumbnail || matched.thumbnail.isEmpty()) {
          return { ok: false, error: 'Could not capture the selected window.' };
        }
      } else {
        const allDisplays = screen.getAllDisplays();
        if (requestedSourceId.startsWith('screen:')) {
          const probeSources = await desktopCapturer.getSources({
            types: ['screen'],
            thumbnailSize: { width: 1, height: 1 }
          });
          const probeMatch = probeSources.find((s) => s.id === requestedSourceId);
          if (probeMatch && probeMatch.display_id) {
            const foundDisplay = allDisplays.find((d) => String(d.id) === String(probeMatch.display_id));
            if (foundDisplay) targetDisplay = foundDisplay;
          }
        }
        shouldHideBoard = !fromOverlay && refWin && !refWin.isDestroyed() && request.hideBoard !== false && targetDisplay.id === refDisplay.id;
        if (shouldHideBoard) {
          refWin.hide();
          await _delay(200);
        } else if (fromOverlay) {
          await _delay(80);
        }

        const tBounds = targetDisplay.bounds;
        const tScale = Math.max(1, Number(targetDisplay.scaleFactor) || 1);
        const screenSources = await desktopCapturer.getSources({
          types: ['screen'],
          thumbnailSize: {
            width: Math.max(1, Math.round(tBounds.width * tScale)),
            height: Math.max(1, Math.round(tBounds.height * tScale))
          }
        });
        matched = requestedSourceId
          ? (screenSources.find((s) => s.id === requestedSourceId) || screenSources.find((s) => String(s.display_id || '') === String(targetDisplay.id)))
          : screenSources.find((s) => String(s.display_id || '') === String(targetDisplay.id));
        if (!matched) matched = screenSources[0];
        if (!matched || !matched.thumbnail) {
          if (shouldHideBoard) _restoreCropperTargetWindow();
          return { ok: false, error: 'Could not capture screen source.' };
        }
      }

      const bounds = targetDisplay.bounds;
      const scaleFactor = Math.max(1, Number(targetDisplay.scaleFactor) || 1);

      pendingCropPayload = {
        dataUrl: matched.thumbnail.toDataURL(),
        width: bounds.width,
        height: bounds.height,
        scaleFactor,
        isWindowSource,
        fromOverlay,
        restoreBoard: shouldHideBoard
      };

      cropperWindow = new BrowserWindow({
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        frame: false,
        transparent: true,
        alwaysOnTop: true,
        skipTaskbar: true,
        hasShadow: false,
        resizable: false,
        movable: false,
        fullscreenable: false,
        backgroundColor: '#00000000',
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
          preload: path.join(ROOT_DIR, 'electron-preload.js')
        }
      });

      try {
        cropperWindow.setAlwaysOnTop(true, 'screen-saver');
      } catch (_) {
        cropperWindow.setAlwaysOnTop(true);
      }
      try {
        cropperWindow.setBounds(bounds);
      } catch (_) {}

      cropperWindow.on('closed', () => {
        cropperWindow = null;
        if (pendingCropPayload && pendingCropPayload.restoreBoard) {
          _restoreCropperTargetWindow();
        }
        if (pendingCropPayload && pendingCropPayload.fromOverlay && overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('app:overlay-capture-done', { cancelled: true });
        }
        pendingCropPayload = null;
      });

      await cropperWindow.loadFile(path.join(ROOT_DIR, 'pages', 'screen-cropper.html'));
      cropperWindow.focus();
      return { ok: true };
    } catch (err) {
      pendingCropPayload = null;
      _restoreCropperTargetWindow();
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('app:get-cropper-image', async () => {
    if (!pendingCropPayload) {
      return { ok: false, error: 'No pending screen capture.' };
    }
    return {
      ok: true,
      dataUrl: pendingCropPayload.dataUrl,
      width: pendingCropPayload.width,
      height: pendingCropPayload.height,
      scaleFactor: pendingCropPayload.scaleFactor,
      isWindowSource: Boolean(pendingCropPayload.isWindowSource)
    };
  });

  ipcMain.handle('app:complete-screen-region-capture', async (_event, payload = {}) => {
    try {
      const targetWin = cropperTargetWindow;
      const meta = pendingCropPayload || {};
      pendingCropPayload = null;

      if (cropperWindow && !cropperWindow.isDestroyed()) {
        cropperWindow.close();
      }
      if (meta.restoreBoard) {
        _restoreCropperTargetWindow();
      }
      if (meta.fromOverlay && overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.webContents.send('app:overlay-capture-done', { cancelled: false });
      }
      if (targetWin && !targetWin.isDestroyed() && payload && payload.dataUrl) {
        targetWin.webContents.send('app:board-insert-capture', {
          dataUrl: payload.dataUrl,
          mimeType: payload.mimeType || 'image/webp',
          width: Number(payload.width) || 320,
          height: Number(payload.height) || 240,
          name: payload.name || ('capture-' + Date.now() + '.webp')
        });
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('app:cancel-screen-region-capture', async () => {
    try {
      const meta = pendingCropPayload || {};
      pendingCropPayload = null;
      if (cropperWindow && !cropperWindow.isDestroyed()) {
        cropperWindow.close();
      }
      if (meta.restoreBoard) {
        _restoreCropperTargetWindow();
      }
      if (meta.fromOverlay && overlayWindow && !overlayWindow.isDestroyed()) {
        overlayWindow.webContents.send('app:overlay-capture-done', { cancelled: true });
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });
}

module.exports = { registerDesktopOverlayIpc };
