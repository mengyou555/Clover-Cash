# Building and releasing Me2

All three targets come from the same web build in `dist/`. Run commands from the `me2/` folder.

## Web PWA

```powershell
npm run build          # outputs dist/ with the service worker and manifest
npm run preview        # test locally at http://localhost:4173
```

Upload `dist/` to any static HTTPS host (Netlify, Vercel, Cloudflare Pages, GitHub Pages). HTTPS is required
for install and offline mode. Riders open the URL and choose "Add to Home screen".

## Android (Capacitor)

Requirements: Android Studio with its SDK, plus a **JDK 21** (Capacitor 8 does not build with JDK 25+).

```powershell
$env:JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-21.0.12.101-hotspot"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"

npm run android:sync   # web build, then copy into android/
npm run android:open   # opens Android Studio
```

- **Test APK:** in `android/`, run `.\gradlew.bat assembleDebug`. The output is `android/app/build/outputs/apk/debug/app-debug.apk`.
- Android keeps a foreground service with an ongoing status notification while active recurring rules exist. It holds a wake lock and checks every 30 seconds using a hidden WebView with the app's local database; a WorkManager catch-up runs every 15 minutes as a fallback. This can noticeably increase battery use, Android may still delay work, and force-stopping the app suspends both until the next launch. Background-created entries appear in the ledger when the app is opened again.
- **Play Store:** in Android Studio, use *Build → Generate Signed App Bundle* (.aab) and create an upload keystore.
  Back up the keystore safely; without it you can never publish updates.
- Set `appId` in `capacitor.config.ts` **before the first Play Store release**. It can never change after that.
- Thai-locale Windows: `android/gradle.properties` forces an English JVM locale. Don't remove it; see the comment there.
- After any web code change, run `npm run android:sync` again.

## Windows (Electron + NSIS)

```powershell
npm run electron:dev   # run the desktop app locally
npm run dist:win       # build the installer: release/Me2-Setup-<version>.exe
```

- If the build fails with `EPERM` or `EBUSY`, antivirus is scanning files mid-build. Add `me2\release` to the
  Defender exclusions, or build elsewhere: `npx electron-builder --win nsis "-c.directories.output=C:\me2-release"`.
- If launching from a VS Code terminal makes the app exit at once, clear the variable first:
  `Remove-Item Env:ELECTRON_RUN_AS_NODE`.
- The installer is **unsigned**, so Windows SmartScreen will warn ("More info → Run anyway"). Signing it
  needs a code-signing certificate (set `CSC_LINK` / `CSC_KEY_PASSWORD`).

## Google Drive backup (optional)

The Drive buttons stay disabled until a client ID is configured. One-time setup:

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project.
2. **APIs & Services → Library**: enable **Google Drive API**.
3. **OAuth consent screen**: set it to External, and add the scope `.../auth/drive.appdata`
   (it only reaches Me2's own hidden app folder, never the rider's files).
4. **Credentials → Create credentials → OAuth client ID → Web application**. Under
   *Authorized JavaScript origins*, add every URL the PWA is served from
   (e.g. `https://me2.example.com` and `http://localhost:5173` for development).
5. Copy `.env.example` to `.env.local`, paste the client ID into `VITE_GOOGLE_CLIENT_ID`, and rebuild.

### Android (native sign-in)

The Android app signs in natively through `@capgo/capacitor-social-login`, because Google blocks
OAuth inside WebViews. It uses the **same Web client ID** from step 4 (`VITE_GOOGLE_CLIENT_ID`).
`MainActivity.java` already forwards the authorization result to the plugin, which the plugin
requires before it will grant the Drive scope.

6. Get the SHA-1 of every key that signs an APK you install:
   - Debug: `cd android; .\gradlew.bat signingReport` (look at `Variant: debug` → `SHA1`).
   - Release: `keytool -list -v -keystore <your-release.keystore> -alias <alias>`.
   - Play Store builds: Play Console → *App integrity* → **App signing key certificate** SHA-1.
7. **Credentials → Create credentials → OAuth client ID → Android**: package name `app.me2.rider`
   and one SHA-1. Create one Android client per SHA-1 (debug, release, Play). Don't paste this
   Android client ID anywhere in the app: Google matches it by package name and SHA-1.
8. While the consent screen is in **Testing**, add each tester's Gmail under **Audience → Test users**.
   (`drive.appdata` is a non-sensitive scope, so publishing doesn't need Google verification.)
9. `npm run build; npx cap sync android`, then build and install the APK.

If sign-in fails with "No credentials available" or `[16] Account reauth failed`, the APK's SHA-1
or package name doesn't match an Android client, or `webClientId` is the Android ID instead of
the Web ID. Filter Logcat for `GoogleProvider`: the plugin logs the package and SHA-1 it sees.

Platform support: **web/PWA** and **Android**. The **Windows** (Electron, `file://`) app still
says Drive isn't available there; it would need the system-browser OAuth flow. The local
**file backup/restore works everywhere**.

## Slip reader (on-device OCR)

Reading a bank-transfer slip runs entirely on the device: Tesseract.js (Thai + English) for the
text, jsQR for the slip's verification QR. Nothing is uploaded, and there is no paid service.

- `npm run dev` / `npm run build` first run `scripts/copy-ocr-assets.mjs`, which copies the engine
  from `node_modules` into `public/ocr/` (generated, so it's in `.gitignore`). If it's ever missing,
  run `npm install`.
- Size: the Android APK and Windows installer carry it (about +7 MB download, 13.5 MB installed).
  The web build doesn't precache it; the service worker caches it the first time a slip is read,
  and it works offline from then on.
- Android packaging unzips `.gz` assets and drops the extension, so the app requests
  `tha.traineddata` there and `tha.traineddata.gz` on the web (see `src/lib/slip/ocr.ts`).
- Android: other apps can share an image to Me2 (`SlipSharePlugin.java`, `ACTION_SEND image/*`).
- The checks only flag a suspicious slip (no QR, a bad QR checksum, the QR's bank differing from
  the slip, the same slip twice, a future date). They can never prove a slip genuine; that takes
  the bank (scan the QR in a bank app, or see the money arrive).

## Before each release

```powershell
npm test               # unit tests
npm run build          # type check and production build
```

Bump `version` in `package.json` (Windows installer name) and `versionCode`/`versionName` in
`android/app/build.gradle` (Play Store).
