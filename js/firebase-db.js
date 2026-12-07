/* ==========================================================================
   Gym Fernando — Firebase Authentication & Cloud Firestore Real-Time DB
   ========================================================================== */

(function (global) {
  'use strict';

  const GymApp = (global.GymApp = global.GymApp || {});

  let appInstance = null;
  let authInstance = null;
  let dbInstance = null;
  let currentUser = null;
  let activeUnsubs = [];

  function getConfig() {
    const cfg = GymApp.FIREBASE_CONFIG;
    if (!cfg || !cfg.apiKey || !cfg.projectId) return null;
    return cfg;
  }

  function hasSdkLoaded() {
    return Boolean(global.firebase && typeof global.firebase.initializeApp === 'function');
  }

  async function initFirebase() {
    const cfg = getConfig();
    if (!cfg) return false;
    if (!hasSdkLoaded()) {
      throw new Error('No se pudo conectar al servidor. Verifica tu conexión a internet y recarga la página.');
    }

    if (appInstance) return true;

    appInstance = global.firebase.initializeApp(cfg, 'gym-fernando-cloud');
    authInstance = appInstance.auth();
    dbInstance = appInstance.firestore();

    try {
      await dbInstance.enablePersistence({ synchronizeTabs: true });
    } catch (_) {
      // Persistence optional in private mode
    }

    return true;
  }

  function mapAuthError(err) {
    const code = (err && err.code) || '';
    if (code === 'auth/invalid-email') return 'El usuario (correo) no es válido.';
    if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      return 'Usuario o contraseña incorrectos.';
    }
    if (code === 'auth/network-request-failed') return 'Sin conexión a internet. Verifica tu red e intenta de nuevo.';
    if (code === 'auth/too-many-requests') return 'Demasiados intentos. Espera un momento e intenta de nuevo.';
    return (err && err.message) || 'No se pudo iniciar sesión.';
  }

  async function signIn(email, password) {
    if (!authInstance) throw new Error('Conexión no inicializada.');
    try {
      const cred = await authInstance.signInWithEmailAndPassword(email.trim(), password);
      currentUser = cred.user;
      return currentUser;
    } catch (err) {
      throw new Error(mapAuthError(err));
    }
  }

  async function resetPassword(email) {
    if (!authInstance) throw new Error('Conexión no inicializada.');
    if (!email || !email.trim()) throw new Error('Escribe tu usuario (correo) primero.');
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
    if (!dbInstance || !currentUser) throw new Error('Inicia sesión para guardar.');
    await gymDocRef(currentUser.uid).set(
      {
        settings: cleanForFirestore(settings),
        updatedAt: new Date().toISOString()
      },
      { merge: true }
    );
  }

  async function saveMember(member) {
    if (!dbInstance || !currentUser) throw new Error('Inicia sesión para guardar.');
    const clean = cleanForFirestore(member);
    await membersColRef(currentUser.uid).doc(clean.id).set(clean);
  }

  async function deleteMember(memberId) {
    if (!dbInstance || !currentUser) throw new Error('Inicia sesión para eliminar.');
    await membersColRef(currentUser.uid).doc(memberId).delete();
  }

  async function savePayment(payment) {
    if (!dbInstance || !currentUser) throw new Error('Inicia sesión para guardar.');
    const clean = cleanForFirestore(payment);
    await paymentsColRef(currentUser.uid).doc(clean.id).set(clean);
  }

  async function deletePayment(paymentId) {
    if (!dbInstance || !currentUser) throw new Error('Inicia sesión para eliminar.');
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

  async function replaceAllData(nextState) {
    if (!dbInstance || !currentUser) throw new Error('Inicia sesión para sincronizar.');
    const uid = currentUser.uid;
    const ops = [];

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
    return {
      configured: Boolean(getConfig()),
      authenticated: Boolean(currentUser),
      userEmail: currentUser ? currentUser.email : null,
      uid: currentUser ? currentUser.uid : null,
      isReady: Boolean(currentUser && dbInstance)
    };
  }

  GymApp.Cloud = {
    getConfig,
    hasSdkLoaded,
    initFirebase,
    signIn,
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
