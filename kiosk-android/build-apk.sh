#!/usr/bin/env bash
# Build VisitorFlowKiosk.apk directly with the Android SDK tools (no Gradle needed).
# Requires: Android SDK (build-tools 34.0.0, platform android-34) + a JDK 17+.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SDK="${ANDROID_HOME:-/c/Users/Mensa Administrator/AppData/Local/Android/Sdk}"
JHOME="${JAVA_HOME:-/c/Program Files/Android/Android Studio/jbr}"
BT="$SDK/build-tools/34.0.0"
ANDROID_JAR="$SDK/platforms/android-34/android.jar"
PKG="in.brndme.visitorflowkiosk"
APP="$HERE/app/src/main"
OUT="$HERE/build"

JAVA="$JHOME/bin/java"; JAVAC="$JHOME/bin/javac"; JAR="$JHOME/bin/jar"; KEYTOOL="$JHOME/bin/keytool"

rm -rf "$OUT"; mkdir -p "$OUT/compiled" "$OUT/gen" "$OUT/classes" "$OUT/dex"

echo "[1/8] compile resources"
"$BT/aapt2.exe" compile --dir "$APP/res" -o "$OUT/compiled/res.zip"

echo "[2/8] link resources -> base.apk + R.java"
# aapt2 needs the package in the manifest; inject it into a build copy so the
# source manifest stays clean (AGP/Android Studio use the build.gradle namespace).
sed "s#<manifest #<manifest package=\"$PKG\" #" "$APP/AndroidManifest.xml" > "$OUT/AndroidManifest.xml"
"$BT/aapt2.exe" link -o "$OUT/base.apk" -I "$ANDROID_JAR" \
  --manifest "$OUT/AndroidManifest.xml" \
  --java "$OUT/gen" --min-sdk-version 26 --target-sdk-version 34 \
  --version-code 1 --version-name 1.0 \
  "$OUT/compiled/res.zip"

echo "[3/8] javac"
RJAVA="$(find "$OUT/gen" -name R.java)"
"$JAVAC" -source 17 -target 17 -classpath "$ANDROID_JAR" -d "$OUT/classes" \
  "$APP/java/in/brndme/visitorflowkiosk/MainActivity.java" "$RJAVA"

echo "[4/8] d8 -> classes.dex"
# Jar the classes first (avoids '$' in R inner-class filenames on the cmdline).
# Use build-tools 37 d8/R8 — the 34.0.0 R8 crashes on JDK 21.
"$JAR" cf "$OUT/classes.jar" -C "$OUT/classes" .
"$JAVA" -cp "$SDK/build-tools/37.0.0/lib/d8.jar" com.android.tools.r8.D8 --min-api 26 \
  --lib "$ANDROID_JAR" --output "$OUT/dex" "$OUT/classes.jar"

echo "[5/8] add classes.dex to apk"
cp "$OUT/base.apk" "$OUT/unsigned.apk"
( cd "$OUT/dex" && "$JAR" uf "$OUT/unsigned.apk" classes.dex )

echo "[6/8] zipalign"
"$BT/zipalign.exe" -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

echo "[7/8] debug keystore"
KS="$HERE/debug.keystore"
[ -f "$KS" ] || "$KEYTOOL" -genkeypair -keystore "$KS" -alias androiddebugkey \
  -storepass android -keypass android -keyalg RSA -keysize 2048 -validity 10000 \
  -dname "CN=Android Debug,O=Android,C=US"

echo "[8/8] sign + verify"
"$JAVA" -cp "$BT/lib/apksigner.jar" com.android.apksigner.ApkSignerTool sign \
  --ks "$KS" --ks-pass pass:android --key-pass pass:android --min-sdk-version 26 \
  --out "$HERE/VisitorFlowKiosk.apk" "$OUT/aligned.apk"
"$JAVA" -cp "$BT/lib/apksigner.jar" com.android.apksigner.ApkSignerTool verify \
  --min-sdk-version 26 "$HERE/VisitorFlowKiosk.apk"
echo "DONE -> $HERE/VisitorFlowKiosk.apk"
