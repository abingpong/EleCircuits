import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";

const DEFAULT_CONFIG = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyDQex7hvVQYpk2wTVYjbVHQP0TXOeqv59o",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "techtools-electro-lab.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "techtools-electro-lab",
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "techtools-electro-lab.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "232333287136",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:232333287136:web:7e4db44d0e3f1b74a43a85",
};

export const firebaseApp: FirebaseApp = getApps().length
  ? getApp()
  : initializeApp(DEFAULT_CONFIG);

export const auth: Auth = getAuth(firebaseApp);
export const db: Firestore = getFirestore(firebaseApp);
