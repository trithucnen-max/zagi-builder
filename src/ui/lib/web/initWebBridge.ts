// Side-effect entry imported FIRST in src/ui/main.tsx so `window.electronAPI`
// is initialized before any module (such as `ipc.ts`) reads it at import time.
import { initWebElectronBridgeIfNeeded } from './webElectronBridge';

if (initWebElectronBridgeIfNeeded()) {
  document.documentElement.dataset.webMode = 'true';
}
