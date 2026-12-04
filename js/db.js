/* ==========================================================================
   Gym Fernando — Local Storage & Persistent Excel File Handle Sync
   Persists application state AND the linked Excel FileSystemFileHandle
   inside IndexedDB so the Excel link survives page reloads and restarts.
   ========================================================================== */

(function (global) {
  'use strict';

  const GymApp = (global.GymApp = global.GymApp || {});

  const DB_NAME = 'GymFernandoLocalDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'stateStore';
  const STATE_KEY = 'gym_state_v1';
  const EXCEL_HANDLE_KEY = 'linked_excel_handle_v1';
  const LS_KEY = 'gym_fernando_state_v1';

  let dbPromise = null;
  let linkedExcelHandle = null;
  let excelPermission = 'none'; // 'none' | 'prompt' | 'granted' | 'denied'

  function openIDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      try {
        const req = global.indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
      } catch (err) {
        reject(err);
      }
    });
    return dbPromise;
  }

  async function idbGet(key) {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbSet(key, value) {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(value, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbDelete(key) {
    const db = await openIDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async function loadState() {
    try {
      const data = await idbGet(STATE_KEY);
      if (data) return data;
    } catch (_) {
      // Fallback below
    }
    try {
      const raw = global.localStorage.getItem(LS_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {
      // No storage available
    }
    return null;
  }

  async function saveState(state) {
    let savedToIDB = false;
    try {
      await idbSet(STATE_KEY, state);
      savedToIDB = true;
    } catch (_) {
      // Try localStorage fallback
    }
    if (!savedToIDB) {
      try {
        global.localStorage.setItem(LS_KEY, JSON.stringify(state));
      } catch (err) {
        console.warn('No se pudo guardar en almacenamiento local:', err);
      }
    }
    return true;
  }

  // --------------------------------------------------------------------------
  // Persistent Excel Handle Management (File System Access API + IndexedDB)
  // --------------------------------------------------------------------------
  function supportsFilePicker() {
    return typeof global.showSaveFilePicker === 'function';
  }

  function supportsOpenFilePicker() {
    return typeof global.showOpenFilePicker === 'function';
  }

  async function restoreLinkedExcelHandle() {
    linkedExcelHandle = null;
    excelPermission = 'none';
    if (!supportsFilePicker()) return getLinkedStatus();

    try {
      const stored = await idbGet(EXCEL_HANDLE_KEY);
      if (stored && typeof stored.queryPermission === 'function') {
        linkedExcelHandle = stored;
        const perm = await stored.queryPermission({ mode: 'readwrite' });
        excelPermission = perm || 'prompt';
      }
    } catch (_) {
      linkedExcelHandle = null;
      excelPermission = 'none';
    }
    return getLinkedStatus();
  }

  async function requestLinkedExcelPermission() {
    if (!linkedExcelHandle) return false;
    try {
      let perm = await linkedExcelHandle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        perm = await linkedExcelHandle.requestPermission({ mode: 'readwrite' });
      }
      excelPermission = perm || 'denied';
      if (excelPermission === 'granted') {
        // Verify file still exists / is accessible
        try {
          await linkedExcelHandle.getFile();
        } catch (fileErr) {
          if (fileErr && fileErr.name === 'NotFoundError') {
            await unlinkFiles();
            throw new Error('El archivo Excel vinculado fue movido o eliminado. Vincula uno nuevo.');
          }
        }
        return true;
      }
      return false;
    } catch (err) {
      if (err && err.message && err.message.includes('movido o eliminado')) throw err;
      excelPermission = 'prompt';
      return false;
    }
  }

  async function pickNewLinkedExcelFile(suggestedName) {
    if (!supportsFilePicker()) {
      throw new Error('Tu navegador no soporta vinculación directa de archivos. Usa Google Chrome o Microsoft Edge.');
    }
    const handle = await global.showSaveFilePicker({
      suggestedName: suggestedName || 'Gym_Fernando_Registro.xlsx',
      types: [
        {
          description: 'Libro de Excel (.xlsx)',
          accept: {
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx']
          }
        }
      ]
    });
    linkedExcelHandle = handle;
    excelPermission = 'granted';
    try {
      await idbSet(EXCEL_HANDLE_KEY, handle);
    } catch (_) {
      // Handle works in-memory even if IDB handle cloning is unsupported
    }
    return handle.name;
  }

  async function pickExistingLinkedExcelFile() {
    if (!supportsOpenFilePicker()) {
      const name = await pickNewLinkedExcelFile();
      return name ? { name, permission: 'granted', isReady: true, file: null } : null;
    }
    const [handle] = await global.showOpenFilePicker({
      multiple: false,
      types: [
        {
          description: 'Libro de Excel (.xlsx)',
          accept: {
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx']
          }
        }
      ]
    });
    if (!handle) return null;

    // Always read the existing file first (read permission is granted by showOpenFilePicker)
    let file = null;
    try {
      file = await handle.getFile();
    } catch (_) {
      file = null;
    }

    // Try requesting readwrite immediately; in Opera/Chromium, if the user spent >5s in the
    // OS dialog, user activation may expire and requestPermission may return 'prompt' or throw
    // SecurityError. Keep the handle anyway so 1 click on "Activar sincronización" activates it!
    let perm = 'prompt';
    try {
      perm = (await handle.queryPermission({ mode: 'readwrite' })) || 'prompt';
      if (perm !== 'granted') {
        perm = (await handle.requestPermission({ mode: 'readwrite' })) || 'prompt';
      }
    } catch (_) {
      perm = 'prompt';
    }

    linkedExcelHandle = handle;
    excelPermission = perm;
    try {
      await idbSet(EXCEL_HANDLE_KEY, handle);
    } catch (_) {
      // Ignore IDB serialization error
    }
    return {
      name: handle.name,
      permission: excelPermission,
      isReady: excelPermission === 'granted',
      file
    };
  }

  async function readLinkedExcelFile() {
    if (!linkedExcelHandle) return null;
    try {
      return await linkedExcelHandle.getFile();
    } catch (_) {
      return null;
    }
  }

  async function writeLinkedExcel(blob) {
    if (!linkedExcelHandle) return false;
    const perm = await linkedExcelHandle.queryPermission({ mode: 'readwrite' });
    excelPermission = perm || 'prompt';
    if (perm !== 'granted') {
      throw new Error('PERMISSION_REQUIRED');
    }
    try {
      const writable = await linkedExcelHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      return true;
    } catch (err) {
      if (err && err.name === 'NotFoundError') {
        await unlinkFiles();
        throw new Error('FILE_NOT_FOUND');
      }
      throw err;
    }
  }

  function getLinkedStatus() {
    return {
      supported: supportsFilePicker(),
      hasHandle: Boolean(linkedExcelHandle),
      excelName: linkedExcelHandle ? linkedExcelHandle.name : null,
      permission: excelPermission, // 'none' | 'prompt' | 'granted' | 'denied'
      isReady: Boolean(linkedExcelHandle) && excelPermission === 'granted'
    };
  }

  async function unlinkFiles() {
    linkedExcelHandle = null;
    excelPermission = 'none';
    try {
      await idbDelete(EXCEL_HANDLE_KEY);
    } catch (_) {
      // Ignore
    }
  }

  GymApp.DB = {
    loadState,
    saveState,
    supportsFilePicker,
    restoreLinkedExcelHandle,
    requestLinkedExcelPermission,
    pickLinkedExcelFile: pickNewLinkedExcelFile,
    pickNewLinkedExcelFile,
    pickExistingLinkedExcelFile,
    readLinkedExcelFile,
    writeLinkedExcel,
    getLinkedStatus,
    unlinkFiles
  };
})(window);
