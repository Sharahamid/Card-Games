# ♠ Scoreboard+ — the scoreboard for everyone

A separate Android app from the original **Scoreboard**. Anyone can install it.
Each person signs in with their own Google (Gmail) account, and the app creates a spreadsheet
just for them, **"Scoreboard — their@gmail.com"**, in their own Google Drive. Every deal
they save is written to it.

|  | Original Scoreboard | Scoreboard+ |
|---|---|---|
| Who it's for | You and your group | Anyone |
| Where scores go | Your Google Sheet | Each person's own Google Sheet |
| App id | `com.sharahamid.scoreboard` | `com.sharahamid.scoreboardplus` |
| Download | Releases → **latest** → `Scoreboard.apk` | Releases → **scoreboard-plus** → `Scoreboard-Plus.apk` |

The two apps install side by side; building one never touches the other.

---

## How it works

- **Sign-in:** the phone's own Google account picker, then Google's permission screen.
- **Permission asked:** only *"See, edit, create and delete only the specific Google Drive files you use with this app"*
  (`drive.file`). The app can open the spreadsheet it made and **nothing else** in the person's Drive.
- **The spreadsheet** has two tabs:
  - **Live Scores** — every deal, running totals, the final total with Winner / Hunter / Busted, and games won.
    Same layout and colours as your original sheet. Each day (or reset) gets its own block.
  - **App data** (hidden) — the app's saved game, so a second phone signed in to the same account carries on
    where the first left off (it checks for changes every 20 seconds).
- **More tab** shows the signed-in email, **Open my spreadsheet** and **Sign out**.
- The screens (`index.html`, `app.js`, `logic.js`) are the same files as the original app, bundled inside the APK.
  Only the storage is different: `public-app/web/store.js`.

---

## One-time setup (about 15 minutes)

Google only lets an app sign people in once it is registered. Do this once, in your own Google account.

### 1 — Create the Google Cloud project
1. Open **https://console.cloud.google.com** and sign in.
2. Top bar → project picker → **New project** → name `Scoreboard Plus` → **Create**, then select it.

### 2 — Switch on the two Google APIs
1. Left menu → **APIs & Services → Library**.
2. Search **Google Sheets API** → **Enable**.
3. Back to the Library, search **Google Drive API** → **Enable**.

### 3 — The sign-in screen people will see
1. Left menu → **Google Auth Platform** (or **APIs & Services → OAuth consent screen**) → **Get started**.
2. **App name:** `Scoreboard+` · **User support email:** your email → **Next**.
3. **Audience:** **External** → **Next**.
4. **Contact information:** your email → **Next** → tick the agreement → **Create**.
5. **Data Access** → **Add or remove scopes** → tick
   `.../auth/drive.file` ("See, edit, create and delete only the specific Google Drive files you use with this app") → **Update** → **Save**.
6. **Audience** → under *Publishing status* click **Publish app** → **Confirm**.
   `drive.file` is not a sensitive permission, so Google does **not** need to review the app and **anyone** can sign in.
   (Don't upload a logo: that would start a brand review.)

### 4 — Register the Android app
1. **Google Auth Platform → Clients → Create client**.
2. **Application type:** **Android** · **Name:** `Scoreboard+ Android`.
3. **Package name:** `com.sharahamid.scoreboardplus`
4. **SHA-1 certificate fingerprint:**
   ```
   3E:DE:D6:CD:5F:5C:3B:D0:58:5C:FA:19:05:C9:2A:DF:DE:1F:DC:3E
   ```
5. **Create**. Nothing needs copying back into the app: Google recognises it by the package name and key.

Until steps 1–4 are done, the app shows *"Google sign-in isn't switched on for this app yet."*

### 5 — Let GitHub build it (one secret)
The app is signed with its own key, `android/app/scoreboardplus.keystore`. Its password is **not** in the code.
1. GitHub → this repository → **Settings → Secrets and variables → Actions → New repository secret**.
2. **Name:** `SCOREBOARD_PLUS_KEY_PASSWORD` · **Secret:** the key password you were given → **Add secret**.
3. **Actions** tab → **Build Scoreboard+ APK (for everyone)** → **Run workflow**.

Keep that password safe. It must stay the same: if the key changes, new versions won't install over old ones,
and the SHA-1 in step 4 would need updating.

---

## Installing on a phone

1. Open **https://github.com/Sharahamid/Card-Games/releases/tag/scoreboard-plus** on the Android phone.
2. Under **Assets**, tap **Scoreboard-Plus.apk**, open it, and allow installing from this source if asked.
3. If **Play Protect** warns that the app is unknown: **More details → Install anyway**.
4. Open **Scoreboard+** → **Continue with Google** → pick the account → **Continue** on Google's permission screen.

---

## Updating

A new APK is built whenever anything in `public-app/`, `index.html`, `app.js` or `logic.js` changes.
Because the screens are bundled inside the app, people need to install the new APK to see screen changes.
It installs over the old one and keeps their sign-in and spreadsheet.

## Files

| File | What it is |
|---|---|
| `web/store.js` | Sign-in screen, account card, and saving to each person's own Google Sheet |
| `android/app/src/main/java/.../MainActivity.java` | The Android window, Google account picker and permission request |
| `android/app/build.gradle` | Copies the shared screens into the app; signing with the Scoreboard+ key |
| `../.github/workflows/build-public-apk.yml` | Builds `Scoreboard-Plus.apk` and publishes it on its own Releases entry |
