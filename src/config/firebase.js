import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyCRa8Wj1LvsZcFXPnex7vjAFkCXdzLSgRc",
  authDomain: "counseling-homework.firebaseapp.com",
  projectId: "counseling-homework",
  storageBucket: "counseling-homework.firebasestorage.app",
  messagingSenderId: "342368091482",
  appId: "1:342368091482:web:6cafae5dd28ecf3dec4763",
  measurementId: "G-LNGGLRPMLK"
};

// Local testing only (npm run dev with VITE_EMULATORS=1): fake project, never the live one.
// import.meta.env.DEV is false in every build, so none of this ships.
const useEmulators = import.meta.env.DEV && import.meta.env.VITE_EMULATORS === '1';
if (useEmulators) firebaseConfig.projectId = 'demo-counseling-partners';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
if (useEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9297', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8282);
}
export default app;
