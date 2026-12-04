/* ==========================================================================
   Gym Fernando (GYM 2) — Configuración de Firebase
   Pega aquí las credenciales web de tu proyecto Firebase (Project Settings ->
   Your apps -> Web app -> firebaseConfig) para que el sitio se conecte
   automáticamente desde cualquier dispositivo sin pedirlas de nuevo.

   Si queda en null, la app mostrará un asistente visual para pegarlas
   directamente en el navegador.
   ========================================================================== */

(function (global) {
  'use strict';

  const GymApp = (global.GymApp = global.GymApp || {});

  // Reemplaza null por tu objeto firebaseConfig cuando tengas tu proyecto listo:
  // GymApp.FIREBASE_CONFIG = {
  //   apiKey: "TU_API_KEY",
  //   authDomain: "tu-proyecto.firebaseapp.com",
  //   projectId: "tu-proyecto",
  //   storageBucket: "tu-proyecto.firebasestorage.app",
  //   messagingSenderId: "1234567890",
  //   appId: "1:1234567890:web:abcdef123456"
  // };
  GymApp.FIREBASE_CONFIG = null;

  GymApp.FIRESTORE_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /gyms/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
      match /{document=**} {
        allow read, write: if request.auth != null && request.auth.uid == userId;
      }
    }
  }
}`;
})(window);
