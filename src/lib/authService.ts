import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { auth, db } from "./firebase";
import type {
  CircuitComponent,
  CircuitMode,
  PinDef,
  SavedCircuit,
  SubcircuitDef,
  SubcircuitPinMap,
  Wire,
} from "../types/circuit";

const AUTH_ERROR_MAP: Record<string, string> = {
  "auth/invalid-email": "Format email tidak valid.",
  "auth/user-disabled": "Akun ini dinonaktifkan.",
  "auth/user-not-found": "Email belum terdaftar. Silakan buat akun di tab Daftar.",
  "auth/wrong-password": "Kata sandi salah. Periksa kembali lalu coba lagi.",
  "auth/invalid-credential": "Email atau kata sandi salah.",
  "auth/email-already-in-use": "Email ini sudah terdaftar. Silakan masuk di tab Masuk.",
  "auth/weak-password": "Kata sandi minimal 6 karakter.",
  "auth/popup-closed-by-user": "Jendela login Google ditutup sebelum selesai.",
  "auth/cancelled-popup-request": "Permintaan login Google dibatalkan.",
  "auth/popup-blocked":
    "Popup diblokir browser. Izinkan popup atau gunakan Email/Kata sandi.",
  "auth/unauthorized-domain": "Domain ini belum terdaftar di Authorized Domains Firebase.",
  "auth/operation-not-supported-in-this-environment":
    "Login Google memerlukan protokol http/https (gunakan hosting atau server lokal, atau masuk dengan Email).",
  "auth/network-request-failed": "Koneksi jaringan bermasalah. Periksa internet kamu.",
  "auth/too-many-requests": "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi.",
};

export function translateAuthError(error: unknown): string {
  const err = error as { code?: string; message?: string } | null | undefined;
  const code = err?.code || "";
  return AUTH_ERROR_MAP[code] || err?.message || "Terjadi kesalahan autentikasi.";
}

export function getDisplayName(user: User | null | undefined): string {
  if (!user) return "";
  if (user.displayName && user.displayName.trim()) return user.displayName.trim();
  if (user.email) return user.email.split("@")[0];
  return "Pengguna";
}

export async function upsertUserProfile(
  user: User,
  extra: { name?: string; nim?: string } = {}
): Promise<void> {
  const payload = {
    displayName: (extra.name || getDisplayName(user)).slice(0, 80),
    nim: String(extra.nim || "").trim().slice(0, 60),
    email: String(user.email || "").slice(0, 160),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, "users", user.uid), payload, { merge: true });
  } catch (err) {
    console.warn("Gagal memperbarui profil Firestore:", err);
  }
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

export async function signUpWithEmail(params: {
  name: string;
  nim?: string;
  email: string;
  password: string;
}): Promise<User> {
  const cleanName = String(params.name || "").trim();
  const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
  if (cleanName) {
    await updateProfile(cred.user, { displayName: cleanName });
  }
  await upsertUserProfile(cred.user, { name: cleanName, nim: params.nim });
  return cred.user;
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(auth, provider);
  await upsertUserProfile(cred.user);
  return cred.user;
}

export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function listCircuits(uid: string): Promise<SavedCircuit[]> {
  const q = query(
    collection(db, "users", uid, "circuits"),
    orderBy("updatedAt", "desc"),
    limit(30)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: String(data.name || "Rangkaian Tanpa Nama"),
      mode: data.mode === "logic" ? "logic" : "electronic",
      components: Array.isArray(data.components) ? (data.components as CircuitComponent[]) : [],
      wires: Array.isArray(data.wires) ? (data.wires as Wire[]) : [],
      ownerName: typeof data.ownerName === "string" ? data.ownerName : undefined,
      updatedAt: data.updatedAt,
    };
  });
}

export async function saveCircuit(
  user: User,
  params: {
    id?: string;
    name: string;
    mode: CircuitMode;
    components: CircuitComponent[];
    wires: Wire[];
  }
): Promise<SavedCircuit> {
  const cleanName = String(params.name || "Rangkaian Tanpa Nama").trim().slice(0, 100);
  const colRef = collection(db, "users", user.uid, "circuits");
  const docRef = params.id ? doc(colRef, params.id) : doc(colRef);
  const mode: CircuitMode = params.mode === "logic" ? "logic" : "electronic";
  const record = {
    name: cleanName || "Rangkaian Tanpa Nama",
    mode,
    components: Array.isArray(params.components) ? params.components : [],
    wires: Array.isArray(params.wires) ? params.wires : [],
    ownerName: getDisplayName(user).slice(0, 80),
    updatedAt: serverTimestamp(),
  };
  await setDoc(docRef, record);
  return {
    id: docRef.id,
    name: record.name,
    mode: record.mode,
    components: record.components,
    wires: record.wires,
    ownerName: record.ownerName,
  };
}

export async function deleteCircuit(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(db, "users", uid, "circuits", id));
}

export async function listCustomICsFromCloud(uid: string): Promise<SubcircuitDef[]> {
  const q = query(
    collection(db, "users", uid, "customICs"),
    orderBy("updatedAt", "desc"),
    limit(24)
  );
  const snap = await getDocs(q);
  const out: SubcircuitDef[] = [];
  for (const d of snap.docs) {
    const data = d.data();
    if (
      typeof data.id === "string" &&
      typeof data.name === "string" &&
      (data.mode === "electronic" || data.mode === "logic") &&
      Array.isArray(data.pins) &&
      Array.isArray(data.pinMap) &&
      Array.isArray(data.components) &&
      Array.isArray(data.wires)
    ) {
      out.push({
        id: data.id,
        name: data.name,
        mode: data.mode,
        pins: data.pins as PinDef[],
        pinMap: data.pinMap as SubcircuitPinMap[],
        components: data.components as CircuitComponent[],
        wires: data.wires as Wire[],
      });
    }
  }
  return out;
}

export async function saveCustomICToCloud(user: User, def: SubcircuitDef): Promise<void> {
  const docId = def.id.slice(0, 80);
  await setDoc(doc(db, "users", user.uid, "customICs", docId), {
    id: docId,
    name: def.name.slice(0, 60),
    mode: def.mode === "logic" ? "logic" : "electronic",
    pins: def.pins.slice(0, 32),
    pinMap: def.pinMap.slice(0, 32),
    components: def.components.slice(0, 60),
    wires: def.wires.slice(0, 160),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteCustomICFromCloud(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(db, "users", uid, "customICs", id.slice(0, 80)));
}
