import { vi, describe, it, expect, beforeEach } from 'vitest';
const mocks = vi.hoisted(() => ({
  auth: { currentUser: { uid: 'admin' } as { uid: string } | null },
}));
vi.mock('firebase/app', () => ({ initializeApp: () => ({}) }));
vi.mock('firebase/auth', () => ({
  getAuth: () => mocks.auth,
  GoogleAuthProvider: class {},
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(),
}));
vi.mock('firebase/firestore', () => ({ getFirestore: () => ({}) }));
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_FIREBASE_API_KEY', 'test');
  vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', 'test');
  vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'test');
  vi.stubEnv('VITE_FIREBASE_APP_ID', 'test');
  mocks.auth.currentUser = { uid: 'admin' };
});
afterEach(() => {
  vi.unstubAllEnvs();
});
describe('cloud sync adapter (mocked Firebase SDK)', () => {
  it('rejects missing or mismatched authentication', async () => {
    mocks.auth.currentUser = null;
    await expect((await import('../firebase')).getFirebaseIdToken('admin')).rejects.toThrow();
  });
  it('fails closed when Firebase is unconfigured', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', '');
    const { configured, getFirebaseIdToken, login } = await import('../firebase');
    expect(configured).toBe(false);
    await expect(getFirebaseIdToken('admin')).rejects.toThrow();
    await expect(login()).rejects.toThrow();
  });
});
