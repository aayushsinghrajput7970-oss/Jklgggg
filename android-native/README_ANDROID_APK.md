# AAYUSH AI — Android APK Build Guide (`com.aayushai.app`)

## Overview
You can package **AAYUSH AI** for Android either via **Capacitor** (`capacitor.config.ts`) or via the lightweight **Kotlin WebView + Camera/Microphone shell** in `android-native/`. Neither approach embeds any Gemini API keys inside the APK — all AI requests flow through your hosted HTTPS backend (`server.ts`).

---

## 1. Register Android App in Firebase (Optional Analytics/Auth)
1. Open [Firebase Console](https://console.firebase.google.com/) and select project **`gen-lang-client-0760621567`**.
2. Add an Android app with package name **`com.aayushai.app`**.
3. Download **`google-services.json`** into `android-native/app/google-services.json`.

---

## 2. Configure Your Hosted Backend URL
Set `-PAAYUSH_WEB_URL=https://your-aayush-ai-domain.web.app` when running Gradle (or edit the fallback in `android-native/app/build.gradle.kts`). HTTPS is required on Android for Camera (`AI Video Call`) and Microphone (`AI Voice`) permissions.

---

## 3. Build Debug or Release APK
Open `android-native/` in **Android Studio** (JDK 17, Android SDK 35) or run via CLI:

```bash
cd android-native
gradle assembleDebug -PAAYUSH_WEB_URL=https://your-aayush-ai-domain.web.app
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

For signed release builds:
```bash
cd android-native
gradle assembleRelease -PAAYUSH_WEB_URL=https://your-aayush-ai-domain.web.app
```

---

## 4. Declared Permissions
- `INTERNET`
- `CAMERA` (runtime requested for AI Video Call)
- `RECORD_AUDIO` & `MODIFY_AUDIO_SETTINGS` (runtime requested for AI Voice & Audio Studio)
- `POST_NOTIFICATIONS`
