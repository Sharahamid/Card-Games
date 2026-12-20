# ♠ Scoreboard — card game score app

A phone app for a 2–6 player card game: **lowest total wins, 250 = busted, 0 in the final deal = Hunter.**
The app is hosted free on **GitHub Pages**, the scores are stored in **Firebase** (free), and every phone sees changes instantly.

---

## 📱 Android app (APK) — for your phone

GitHub builds the app automatically. To install it:

1. On your Android phone, open **https://github.com/Sharahamid/Card-Games/releases/tag/latest**
2. Under **Assets**, tap **Scoreboard.apk** to download it.
3. Open the downloaded file. If Android asks, tap **Settings → Allow from this source**, go back, and tap **Install**.
4. If **Play Protect** warns that the app is unknown, tap **More details → Install anyway** (normal for apps not from the Play Store).
5. Open **Scoreboard** from your home screen. You can uninstall the old APK from the converter website.

The app opens your scoreboard link full screen, keeps clear of the phone's own buttons, reloads by itself after 10+ minutes in the background,
shows a **Try again** screen if there's no internet, and needs **back pressed twice** to close.
Changes you deploy in Apps Script show up in the app automatically — no reinstall needed.
A new APK is only built when the files in the `android/` folder change.

---

## 🌍 Scoreboard+ — a separate app for everyone

Want other people to use the scoreboard too? **Scoreboard+** is a second app that installs next to this one.
Each person signs in with their own Google account and gets their own Google Sheet.
See **[public-app/README.md](public-app/README.md)** for setup and the download link.

---

## One-time setup (about 20–30 minutes)

### Part A — Create the Firebase "score box" (free)

1. Go to **https://console.firebase.google.com** and sign in with your Google account.
2. Click **Create a project** → name it `Card Games` → **Continue**.
   Turn **Google Analytics off** → **Create project** → **Continue**.
3. **Switch on the silent guest sign-in** (no email or password for players):
   left menu **Build → Authentication → Get started → Sign-in method → Anonymous → Enable → Save**.
4. **Allow your GitHub address:** still in Authentication, open **Settings → Authorized domains → Add domain** →
   type `sharahamid.github.io` → **Add**.
5. **Create the database:** left menu **Build → Firestore Database → Create database**.
   Location: **asia-south1 (Mumbai)** (closest to Bangladesh) → **Next** → **Start in production mode** → **Create**.
6. **Set who may use it:** in Firestore, open the **Rules** tab, delete everything there, paste this, then click **Publish**:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /scoreboard/{doc} {
         allow read, write: if request.auth != null;
       }
     }
   }
   ```

7. **Get the app's settings:** click the **gear ⚙ → Project settings**. Under **Your apps**, click the **`</>`** (Web) icon.
   Nickname: `Scoreboard` → **Register app** (leave "Firebase Hosting" unticked).
   You'll see a block that starts with `const firebaseConfig = {`. **Copy those 6 lines** (apiKey … appId).
8. Put them in the app — either send them to Claude, or on GitHub open **`firebase-config.js` → ✏️ Edit**,
   replace each `PASTE_HERE` with the matching value, and click **Commit changes**.
   (These values are not secret — they only say which Firebase project to use.)

### Part B — Switch on GitHub Pages

1. On GitHub, open this repository → **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **Deploy from a branch**.
   Branch: **main**, folder: **/ (root)** → **Save**.
3. After 1–2 minutes the app is live at **https://sharahamid.github.io/Card-Games/**

### Part C — Keep the "Live Scores" tab in your Google Sheet (optional)

1. Open your Google Sheet → **Extensions → Apps Script**.
2. Replace everything in **Code.gs** with the file **`google-sheet/Code.gs`** from this repository. Delete **Index.html**.
3. **Save**, then **Deploy → Manage deployments → ✏️ pencil → Version: New version → Deploy**.
4. Copy the **/exec** link and put it in `firebase-config.js` as `SHEET_URL` (or send it to Claude).
   Anyone opening the old Apps Script link is now sent to the new app automatically.

### Part D — Install on each phone

1. Open **https://sharahamid.github.io/Card-Games/** in **Chrome**.
2. Tap **⋮ → Install app** (or **Add to Home screen**). The ♠ Scoreboard icon appears like a normal app — no APK needed.
3. You can uninstall the old APK.
   iPhone: open the link in **Safari → Share → Add to Home Screen**.

---

## Files

| File | What it is |
|---|---|
| `index.html` | The screens and design |
| `app.js` | What the screens do |
| `logic.js` | The game rules (250 bust, lowest wins, Hunter, 9 AM fresh start) |
| `store.js` | Saving to and reading from Firebase |
| `firebase-config.js` | **Your** Firebase settings and optional sheet link |
| `manifest.webmanifest`, `sw.js`, `icons/` | Let Chrome install it as an app |
| `google-sheet/Code.gs` | The small Google Sheet link for the Live Scores tab |

Every change pushed to GitHub shows up on all phones the next time the app is opened.
