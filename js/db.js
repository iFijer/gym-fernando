/* ==========================================================================
   Gym Fernando — Local Storage & File Sync Layer (IndexedDB + Fallback)
   Stores all members (including photos), payments, and settings locally
   in IndexedDB (high capacity for photos), with automatic localStorage
   fallback and optional File System Access API auto-sync for Excel/Drive.
   ========================================================================== */

(function (global) {
  'use strict';

  const GymApp = (global.GymApp = global.GymApp || {});

  const DB_NAME = 'GymFernandoLocalDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'stateStore';
  const STATE_KEY = 'gym_state_v1';
  const LS_KEY = 'gym_fernando_state_v1';

  let dbPromise = null;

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

  // Linked file handles (File System Access API for local Excel / Google Drive Desktop folder)
  let linkedExcelHandle = null;
  let linkedJsonHandle = null;

  function supportsFilePicker() {
    return typeof global.showSaveFilePicker === 'function';
  }

  async function pickLinkedExcelFile() {
    if (!supportsFilePicker()) {
      throw new Error('Tu navegador no soporta guardado automático directo. Usa Chrome o Edge, o utiliza el botón "Descargar Excel".');
    }
    const handle = await global.showSaveFilePicker({
      suggestedName: 'Gym_Fernando_Registro.xlsx',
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
    return handle.name;
  }

  async function writeLinkedExcel(blob) {
    if (!linkedExcelHandle) return false;
    const writable = await linkedExcelHandle.createWritable();
    await writable.write(blob);
    await writable.close();
    return true;
  }

  async function pickLinkedJsonFile() {
    if (!supportsFilePicker()) {
      throw new Error('Tu navegador no soporta guardado automático directo. Usa Chrome o Edge, o utiliza el botón "Descargar Respaldo".');
    }
    const handle = await global.showSaveFilePicker({
      suggestedName: 'Gym_Fernando_Respaldo_Completo.json',
      types: [
        {
          description: 'Respaldo Completo con Fotos (.json)',
          accept: { 'application/json': ['.json'] }
        }
      ]
    });
    linkedJsonHandle = handle;
    return handle.name;
  }

  async function writeLinkedJson(jsonString) {
    if (!linkedJsonHandle) return false;
    const writable = await linkedJsonHandle.createWritable();
    await writable.write(jsonString);
    await writable.close();
    return true;
  }

  function getLinkedStatus() {
    return {
      excelName: linkedExcelHandle ? linkedExcelHandle.name : null,
      jsonName: linkedJsonHandle ? linkedJsonHandle.name : null
    };
  }

  function unlinkFiles() {
    linkedExcelHandle = null;
    linkedJsonHandle = null;
  }

  GymApp.DB = {
    loadState,
    saveState,
    supportsFilePicker,
    pickLinkedExcelFile,
    writeLinkedExcel,
    pickLinkedJsonFile,
    writeLinkedJson,
    getLinkedStatus,
    unlinkFiles
  };
})(window);
