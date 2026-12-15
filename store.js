/**
 * Where the scores live: one Firestore document shared by every phone.
 * Every change goes through a transaction, so two phones can never save
 * the same deal twice, and every phone hears about changes instantly.
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getFirestore, doc, onSnapshot, runTransaction } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { firebaseConfig, SHEET_URL } from './firebase-config.js';
import { rollDay } from './logic.js';

export function createStore() {
  if (!firebaseConfig.apiKey || firebaseConfig.apiKey.includes('PASTE')) throw new Error('not set up');
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const ref = doc(db, 'scoreboard', 'main');

  const ready = new Promise((resolve, reject) => {
    onAuthStateChanged(auth, user => { if (user) resolve(user); });
    signInAnonymously(auth).catch(reject);   // no email or password — a silent guest pass
  });

  const read = snap => (snap.exists() ? JSON.parse(snap.data().json) : null);

  return {
    /** cb(state, {offline}) runs now and on every change from any phone */
    subscribe(cb, onError) {
      ready.then(() => onSnapshot(ref, { includeMetadataChanges: true },
        snap => cb(read(snap), { offline: snap.metadata.fromCache }),
        onError)).catch(onError);
    },
    /** fn(state) changes the state; it is saved only if nobody else saved in between */
    async transact(fn) {
      await ready;
      const s = await runTransaction(db, async tx => {
        const snap = await tx.get(ref);
        let st = rollDay(read(snap));            // past 9 AM? start a fresh day first
        st = fn(st) || st;
        st.rev = (st.rev || 0) + 1;
        tx.set(ref, { json: JSON.stringify(st), savedAt: Date.now() });
        return st;
      });
      sendToSheet(s);
      return s;
    }
  };
}

/** Copy the day's scores to the Google Sheet "Live Scores" tab (if a sheet link is set). */
function sendToSheet(state) {
  if (!SHEET_URL) return;
  try {
    fetch(SHEET_URL, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(state) });
  } catch (e) { /* the sheet is a copy; the app never waits for it */ }
}
