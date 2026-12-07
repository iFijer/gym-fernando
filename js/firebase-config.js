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

  GymApp.FIREBASE_CONFIG = {
    apiKey: "AIzaSyD8SzeSqiO22ZtTf83gBytaOJtG9IcSuvs",
    authDomain: "gym-fernando-4e4f7.firebaseapp.com",
    projectId: "gym-fernando-4e4f7",
    storageBucket: "gym-fernando-4e4f7.firebasestorage.app",
    messagingSenderId: "909310275942",
    appId: "1:909310275942:web:99bc7aec90c26d7b2698a7",
    measurementId: "G-9NMZX7D5XJ"
  };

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
