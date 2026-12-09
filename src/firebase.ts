import { actorUid, companyId, cacheOwner, getWorkspaceSession } from './workspaceIdentity';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};
export const configured = Object.values(config).every(Boolean);
const app = configured ? initializeApp(config) : null;
const auth = app ? getAuth(app) : null;
export const observeAuth = (callback: (user: User | null) => void) =>
  auth ? onAuthStateChanged(auth, callback) : () => {};
export const login = async () => {
  if (!auth) throw Error('ยังไม่ได้ตั้งค่า Firebase');
  return signInWithPopup(auth, new GoogleAuthProvider());
};
export const logout = async () => {
  if (auth) await signOut(auth);
};
export function getSessionIdentity() {
  return auth?.currentUser
    ? { uid: auth.currentUser.uid, email: auth.currentUser.email ?? '' }
    : null;
}
export async function getFirebaseIdToken(owner: string) {
  const user = auth?.currentUser;
  if (!user || user.uid !== owner) throw Error('กรุณาเข้าสู่ระบบก่อนเชื่อมต่อ backend');
  return user.getIdToken();
}
export function identityDatabase() {
  if (!app || !auth?.currentUser) throw Error('กรุณาเข้าสู่ระบบก่อนเชื่อมต่อ');
  return getFirestore(app);
}
export function ownerDatabase(owner: string) {
  const scope = getWorkspaceSession();
  if (
    !app ||
    auth?.currentUser?.uid !== actorUid(owner) ||
    (scope && cacheOwner(scope) !== owner) ||
    (companyId(owner) !== actorUid(owner) && !scope)
  )
    throw Error('กรุณาเลือกบริษัทและเข้าสู่ระบบก่อนเชื่อมต่อ');
  return getFirestore(app);
}
