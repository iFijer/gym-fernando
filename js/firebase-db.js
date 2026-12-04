/* ==========================================================================
   Gym Fernando (GYM 2) — Firebase Authentication & Cloud Firestore Real-Time DB
   Sincroniza clientes, pagos, saldos y ajustes en tiempo real entre todos tus
   dispositivos (PC, laptop, tablet y celular) usando Firebase Auth + Firestore.
   ========================================================================== */

(function (global) {
  'use strict';

  const GymApp = (global.GymApp = global.GymApp || {});

  const CONFIG_STORAGE_KEY = 'gym_fernando_firebase_config_v1';

  let appInstance = null;
  let authInstance = null;
  let dbInstance = null;
  let activeConfig = null;
  let currentUser = null;
  let activeUnsubs = [];

  function isValidConfig(cfg) {
    return Boolean(
      cfg &&
      typeof cfg === 'object' &&
      typeof cfg.apiKey === 'string' && cfg.apiKey.trim().length > 5 &&
      typeof cfg.projectId === 'string' && cfg.projectId.trim().length > 1
    );
  }

  /**
   * Accepts either pure JSON or the JS snippet copied straight from Firebase Console:
   *   const firebaseConfig = { apiKey: "...", authDomain: "...", projectId: "..." };
   */
  function parseConfigInput(rawText) {
    const text = String(rawText || '').trim();
    if (!text) throw new Error('Pega la configuración de Firebase para continuar.');

    // Extract object literal between first { and last }
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) {
      throw new Error('No se encontró un objeto de configuración válido ({ apiKey, projectId, ... }).');
    }
    const objBody = text.slice(start, end + 1);

    // Try standard JSON first
    try {
      const parsed = JSON.parse(objBody);
      if (isValidConfig(parsed)) return sanitizeConfig(parsed);
    } catch (_) {
      // Fallback: parse Firebase JS snippet keys safely via regex (no eval!)
    }

    const keys = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId', 'measurementId'];
    const extracted = {};
    keys.forEach((k) => {
      const re = new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`);
      const m = re.exec(objBody);
      if (m && m[1]) extracted[k] = m[1].trim();
    });

    if (!isValidConfig(extracted)) {
      throw new Error('Faltan campos obligatorios (apiKey y projectId). Copia el bloque firebaseConfig completo desde Firebase Console.');
    }
    return sanitizeConfig(extracted);
  }

  function sanitizeConfig(cfg) {
    const clean = {
      apiKey: String(cfg.apiKey || '').trim(),
      authDomain: String(cfg.authDomain || `${String(cfg.projectId || '').trim()}.firebaseapp.com`).trim(),
      projectId: String(cfg.projectId || '').trim()
    };
    if (cfg.storageBucket) clean.storageBucket = String(cfg.storageBucket).trim();
    if (cfg.messagingSenderId) clean.messagingSenderId = String(cfg.messagingSenderId).trim();
    if (cfg.appId) clean.appId = String(cfg.appId).trim();
    return clean;
  }

  function getConfig() {
    if (isValidConfig(GymApp.FIREBASE_CONFIG)) {
      return sanitizeConfig(GymApp.FIREBASE_CONFIG);
    }
    try {
      const raw = global.localStorage.getItem(CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (isValidConfig(parsed)) return sanitizeConfig(parsed);
      }
    } catch (_) {
      // Ignore storage error
    }
    return null;
  }

  function isHardcodedConfig() {
    return isValidConfig(GymApp.FIREBASE_CONFIG);
  }

  function saveCustomConfig(cfg) {
    const clean = sanitizeConfig(cfg);
    if (!isValidConfig(clean)) {
      throw new Error('Configuración de Firebase inválida.');
    }
    global.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(clean));
    return clean;
  }

  function clearCustomConfig() {
    try {
      global.localStorage.removeItem(CONFIG_STORAGE_KEY);
    } catch (_) {
      // Ignore
    }
  }

  function hasSdkLoaded() {
    return Boolean(global.firebase && typeof global.firebase.initializeApp === 'function');
  }

  async function initFirebase(overrideConfig) {
    const cfg = overrideConfig ? sanitizeConfig(overrideConfig) : getConfig();
    if (!isValidConfig(cfg)) return false;
    if (!hasSdkLoaded()) {
      throw new Error('No se pudo cargar el SDK de Firebase. Verifica tu conexión a internet y recarga la página.');
    }

    // Reinitialize cleanly if project changed
    if (appInstance && activeConfig && activeConfig.projectId === cfg.projectId && activeConfig.apiKey === cfg.apiKey) {
      return true;
    }

    stopSubscriptions();

    if (global.firebase.apps && global.firebase.apps.length > 0) {
      const existing = global.firebase.apps.find((a) => a.name === 'gym-fernando-cloud');
      if (existing) {
        try {
          await existing.delete();
        } catch (_) {
          // Ignore delete failure
        }
      }
    }

    appInstance = global.firebase.initializeApp(cfg, 'gym-fernando-cloud');
    authInstance = appInstance.auth();
    dbInstance = appInstance.firestore();
    activeConfig = cfg;

    // Enable offline cache so app keeps working smoothly even during brief Wi-Fi drops
    try {
      await dbInstance.enablePersistence({ synchronizeTabs: true });
    } catch (_) {
      // Persistence may fail in private mode or older browsers; Firestore still works online
    }

    return true;
  }

  function mapAuthError(err) {
    const code = (err && err.code) || '';
    if (code === 'auth/invalid-email') return 'El correo electrónico no es válido.';
    if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      return 'Correo o contraseña incorrectos.';
    }
    if (code === 'auth/email-already-in-use') return 'Ese correo ya está registrado. Usa "Iniciar sesión".';
    if (code === 'auth/weak-password') return 'La contraseña debe tener al menos 6 caracteres.';
    if (code === 'auth/operation-not-allowed') {
      return 'Activa el proveedor "Correo electrónico / contraseña" en Firebase Console -> Authentication -> Sign-in method.';
    }
    if (code === 'auth/network-request-failed') return 'Sin conexión a internet. Verifica tu red e intenta de nuevo.';
    if (code === 'auth/too-many-requests') return 'Demasiados intentos. Espera un momento e intenta de nuevo.';
    if (code === 'auth/api-key-not-valid.-please-pass-a-valid-api-key.' || code === 'auth/invalid-api-key') {
      return 'La apiKey de Firebase no es válida. Revisa tu configuración de Firebase.';
    }
    return (err && err.message) || 'Error de autenticación con Firebase.';
  }

  async function signIn(email, password) {
    if (!authInstance) throw new Error('Firebase no está inicializado.');
    try {
      const cred = await authInstance.signInWithEmailAndPassword(email.trim(), password);
      currentUser = cred.user;
      return currentUser;
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }

  async function signUp(email, password) {
    if (!authInstance) throw new Error('Firebase no está inicializado.');
    try {
      const cred = await authInstance.createUserWithEmailAndPassword(email.trim(), password);
      currentUser = cred.user;
      return currentUser;
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }

  async function resetPassword(email) {
    if (!authInstance) throw new Error('Firebase no está inicializado.');
    if (!email || !email.trim()) throw new Error('Escribe tu correo electrónico primero.');
    try {
      await authInstance.sendPasswordResetEmail(email.trim());
      return true;
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }

  async function signOut() {
    stopSubscriptions();
    currentUser = null;
    if (authInstance) {
      await authInstance.signOut();
    }
  }

  function onAuthStateChanged(callback) {
    if (!authInstance) return () => {};
    return authInstance.onAuthStateChanged((user) => {
      currentUser = user || null;
      callback(currentUser);
    });
  }

  function stopSubscriptions() {
    activeUnsubs.forEach((fn) => {
      try { fn(); } catch (_) {}
    });
    activeUnsubs = [];
  }

  function gymDocRef(uid) {
    return dbInstance.collection('gyms').doc(uid);
  }

  function membersColRef(uid) {
    return gymDocRef(uid).collection('members');
  }

  function paymentsColRef(uid) {
    return gymDocRef(uid).collection('payments');
  }

  /**
   * Real-time listener on gyms/{uid} (settings), /members, and /payments.
   * Fires onUpdate once all 3 initial snapshots arrive and on every subsequent change.
   */
  function subscribeGymData(uid, onUpdate, onError) {
    stopSubscriptions();
    if (!dbInstance || !uid) return () => {};

    let gotSettings = false;
    let gotMembers = false;
    let gotPayments = false;

    const latest = {
      settings: null,
      members: [],
      payments: [],
      fromCache: false
    };

    const emitIfReady = () => {
      if (gotSettings && gotMembers && gotPayments) {
        onUpdate({
          settings: latest.settings,
          members: latest.members.slice(),
          payments: latest.payments.slice(),
          fromCache: latest.fromCache
        });
      }
    };

    const handleErr = (err) => {
      if (typeof onError === 'function') onError(err);
    };

    const u1 = gymDocRef(uid).onSnapshot((snap) => {
      gotSettings = true;
      latest.fromCache = Boolean(snap.metadata && snap.metadata.fromCache);
      const data = snap.exists ? snap.data() : null;
      latest.settings = data && data.settings ? data.settings : null;
      emitIfReady();
    }, handleErr);

    const u2 = membersColRef(uid).onSnapshot((snap) => {
      gotMembers = true;
      latest.fromCache = Boolean(snap.metadata && snap.metadata.fromCache);
      const list = [];
      snap.forEach((doc) => {
        const d = doc.data() || {};
        list.push({ ...d, id: d.id || doc.id });
      });
      latest.members = list;
      emitIfReady();
    }, handleErr);

    const u3 = paymentsColRef(uid).onSnapshot((snap) => {
      gotPayments = true;
      latest.fromCache = Boolean(snap.metadata && snap.metadata.fromCache);
      const list = [];
      snap.forEach((doc) => {
        const d = doc.data() || {};
        list.push({ ...d, id: d.id || doc.id });
      });
      latest.payments = list;
      emitIfReady();
    }, handleErr);

    activeUnsubs = [u1, u2, u3];
    return stopSubscriptions;
  }

  function cleanForFirestore(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  async function saveSettings(settings) {
    if (!dbInstance || !currentUser) throw new Error('Inicia sesión en Firebase para guardar.');
    await gymDocRef(currentUser.uid).set(
      {
        settings: cleanForFirestore(settings),
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
  }

  async function saveMember(member) {
    if (!dbInstance || !currentUser) throw new Error('Inicia sesión en Firebase para guardar.');
    const clean = cleanForFirestore(member);
    await membersColRef(currentUser.uid).doc(clean.id).set(clean);
  }

  async function deleteMember(memberId) {
    if (!dbInstance || !currentUser) throw new Error('Inicia sesión en Firebase para eliminar.');
    await membersColRef(currentUser.uid).doc(memberId).delete();
  }

  async function savePayment(payment) {
    if (!dbInstance || !currentUser) throw new Error('Inicia sesión en Firebase para guardar.');
    const clean = cleanForFirestore(payment);
    await paymentsColRef(currentUser.uid).doc(clean.id).set(clean);
  }

  async function deletePayment(paymentId) {
    if (!dbInstance || !currentUser) throw new Error('Inicia sesión en Firebase para eliminar.');
    await paymentsColRef(currentUser.uid).doc(paymentId).delete();
  }

  async function commitOpsInChunks(ops) {
    const CHUNK = 400;
    for (let i = 0; i < ops.length; i += CHUNK) {
      const batch = dbInstance.batch();
      const slice = ops.slice(i, i + CHUNK);
      slice.forEach((op) => {
        if (op.type === 'set') batch.set(op.ref, op.data, op.options || undefined);
        else if (op.type === 'delete') batch.delete(op.ref);
      });
      await batch.commit();
    }
  }

  /**
   * Replaces all Firestore gym data (used for JSON restore, demo load, wipe, or GYM1 migration).
   */
  async function replaceAllData(nextState) {
    if (!dbInstance || !currentUser) throw new Error('Inicia sesión en Firebase para sincronizar.');
    const uid = currentUser.uid;
    const ops = [];

    // 1. Settings
    ops.push({
      type: 'set',
      ref: gymDocRef(uid),
      data: {
        settings: cleanForFirestore(nextState.settings || {}),
        isDemo: Boolean(nextState.isDemo),
        updatedAt: new Date().toISOString()
      },
      options: { merge: true }
    });

    // 2. Diff & replace members
    const existingMembers = await membersColRef(uid).get();
    const nextMemberIds = new Set((nextState.members || []).map((m) => m.id));
    existingMembers.forEach((doc) => {
      if (!nextMemberIds.has(doc.id)) {
        ops.push({ type: 'delete', ref: doc.ref });
      }
    });
    (nextState.members || []).forEach((m) => {
      const clean = cleanForFirestore(m);
      ops.push({ type: 'set', ref: membersColRef(uid).doc(clean.id), data: clean });
    });

    // 3. Diff & replace payments
    const existingPayments = await paymentsColRef(uid).get();
    const nextPaymentIds = new Set((nextState.payments || []).map((p) => p.id));
    existingPayments.forEach((doc) => {
      if (!nextPaymentIds.has(doc.id)) {
        ops.push({ type: 'delete', ref: doc.ref });
      }
    });
    (nextState.payments || []).forEach((p) => {
      const clean = cleanForFirestore(p);
      ops.push({ type: 'set', ref: paymentsColRef(uid).doc(clean.id), data: clean });
    });

    await commitOpsInChunks(ops);
  }

  function getStatus() {
    const cfg = activeConfig || getConfig();
    return {
      configured: Boolean(cfg),
      hardcoded: isHardcodedConfig(),
      projectId: cfg ? cfg.projectId : null,
      authenticated: Boolean(currentUser),
      userEmail: currentUser ? currentUser.email : null,
      uid: currentUser ? currentUser.uid : null,
      isReady: Boolean(cfg && currentUser && dbInstance)
    };
  }

  GymApp.Cloud = {
    getConfig,
    isHardcodedConfig,
    parseConfigInput,
    saveCustomConfig,
    clearCustomConfig,
    hasSdkLoaded,
    initFirebase,
    signIn,
    signUp,
    resetPassword,
    signOut,
    onAuthStateChanged,
    subscribeGymData,
    stopSubscriptions,
    saveSettings,
    saveMember,
    deleteMember,
    savePayment,
    deletePayment,
    replaceAllData,
    getStatus
  };
})(window);
