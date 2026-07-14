# VisitorFlow Kiosk — Android app

A tiny full-screen Android app that turns any Android 8.0+ tablet into a VisitorFlow **self check-in kiosk**. It's a locked WebView that opens the reception server straight into the self check-in screen (`http://172.16.0.26:8080/?kiosk=1`) — no login, no browser chrome, back button disabled. It always shows the live app from the server (nothing is stored on the tablet), so you never need to rebuild it when the web app changes.

- Package: `in.brndme.visitorflowkiosk` · label **VisitorFlow Kiosk**
- Min Android: 8.0 (API 26) · Target: 14 (API 34)
- Prebuilt APK: **`VisitorFlowKiosk.apk`** (debug-signed, ready to sideload)

## Install on the tablet
1. Copy `VisitorFlowKiosk.apk` to the tablet (USB, or download it once from the app server).
2. On the tablet: **Settings → Apps → Special access → Install unknown apps** → allow the app you'll open the APK with (Files/Chrome).
3. Tap the APK → **Install**.
4. Make sure the tablet is on the **same network** as the server (it must reach `172.16.0.26:8080`).
5. Open **VisitorFlow Kiosk** — it boots straight into self check-in.

## Lock it down (recommended for reception)
- **Screen pinning:** Settings → Security → *App pinning/Screen pinning* → On. Open the app, then pin it so guests can't leave it.
- Optionally enable *Kiosk / Digital signage / Assigned access* mode if the tablet's launcher supports it, or a dedicated kiosk launcher (e.g. Fully Kiosk) pointing at the same app.
- To exit self check-in from inside the app, tap **✕ Exit** (top-right) → it shows the staff sign-in screen.

## Change the server address
The server URL lives in `app/src/main/res/values/strings.xml` (`kiosk_url`). Edit it and rebuild if the server IP/port changes.

## Rebuild the APK
This machine has the Android SDK + JDK, so a Gradle-free build script is included:
```bash
export JAVA_HOME="/c/Program Files/Android/Android Studio/jbr"
export ANDROID_HOME="/c/Users/Mensa Administrator/AppData/Local/Android/Sdk"
bash build-apk.sh      # -> VisitorFlowKiosk.apk
```
The script uses `aapt2 → javac → d8 (build-tools 37) → zipalign → apksigner` directly. (Gradle currently fails on this machine due to a JDK NIO loopback issue in the VM; the standard `settings.gradle`/`build.gradle` are included for building on any normal machine / Android Studio.)

## Notes
- Debug-signed (fine for internal sideloading). For a managed/Play deployment you'd sign with a release key.
- The APK never expires and needs no rebuild when the VisitorFlow web app is updated — it just reloads the server.
