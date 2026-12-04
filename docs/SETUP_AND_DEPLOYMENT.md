# AAYUSH AI — Complete Setup, Status Matrix, Testing & Android APK Guide

## 1. Complete Feature Status Matrix

| Module / Capability | Status | Engine / Persistence |
|---|---|---|
| AI Chat (Streaming, 503 Auto-Retry, 12 Personalities, Export) | **Working (Free-First)** | `gemini-4-hydrogen` / `gemini-3.1-flash-lite` + Firestore `conversations` |
| AI Live Voice & AI Video Call | **Working (Free-First)** | `gemini-3.8-live` (`v1beta` WS) + 16kHz/24kHz PCM + Firestore history |
| Web Research, Fact Check, Compare, URL Context | **Working (Free-First)** | `gemini-4-hydrogen` + Google Search & URL Context grounding |
| Coding Studio & Three.js 3D Inspector | **Working (Free-First)** | `gemini-4-hydrogen` + Three.js WebGL + Firestore `user_projects` |
| Document Studio (PDF/DOCX/XLSX/OCR + Converter) | **Working (Free-First)** | `gemini-4-hydrogen` + `JSZip` XML + Firestore `user_files` |
| AI Data Analyst (CSV/XLSX + SVG Charts) | **Working (Free-First)** | Client CSV/XLSX parser + SVG charts + `/api/ai/data-analyze` |
| AI Learning (Tutor, Math, Science, Quiz, Flashcards) | **Working (Free-First)** | `gemini-4-hydrogen` + Firestore progress save |
| Business & Creator Tools (Mind Maps, Slides, Flowcharts) | **Working (Free-First)** | `/api/ai/studio-tools` + SVG Mind Map & Slide Deck preview |
| Audio TTS (Single/Dual), STT, Local SFX Synth | **Working (Free-First)** | `gemini-3.8-flash-lite-tts` / `gemini-3.5-transcribe` + Web Audio |
| Image Analysis, Canvas Editor & Video Subtitles/.WebM | **Working (Free-First)** | Multimodal analysis + Client Canvas/MediaRecorder |
| Agents, Workflows, Notifications, Community, Projects | **Working (Firestore Spark)** | Verified Firebase Auth + Cloud Firestore strict rules |
| Google Calendar / Gmail / Drive External Sync | **Not Connected** | OAuth not provisioned; local `.ICS` calendar export is active |
| Cloud Image Gen / Cloud Video Gen / Lyria Music Gen | **Disabled (Free-First Mode)** | Paid Gemini endpoints blocked (`403 PAID_FEATURE_DISABLED`) |

---

## 2. Free-First Spark Architecture
- **Server-Side API Security**: `GEMINI_API_KEY` stays strictly in `server.ts` environment variables and is never exposed to browser JS bundles.
- **Rate Limits & Quotas**: Sliding-window rate limiters (`api`, `ai`, `session`, `contact`, `ws-upgrade`) plus daily IP safety guard (`DAILY_FREE_LIMIT_IP`) and per-user Firestore daily quota enforcement.
- **Firestore Security**: All collections (`users_public`, `users_private`, `conversations`, `user_memories`, `custom_assistants`, `custom_personalities`, `user_files`, `user_projects`, `workflows`, `notifications`, `installed_plugins`, `community_posts`, `abuse_reports`, `blocked_users`, `support_tickets`, `usage_logs`, `error_logs`) enforce verified-owner UID checks and field validation in `firestore.rules`.

---

## 3. Local Setup, Verification & Testing Guide
1. **Install & Configure**:
   ```bash
   npm install
   cp .env.example .env
   # Add GEMINI_API_KEY=... in .env
   ```
2. **Start Dev Server**:
   ```bash
   npm run dev
   ```
3. **Run Typecheck, Build & Security Rules Tests**:
   ```bash
   npx tsc --noEmit
   npm run build
   ```
4. **HTTP Smoke Checks** (while `npm run dev` or `npm start` is running on port 3000):
   ```bash
   curl -s http://localhost:3000/api/health
   curl -s http://localhost:3000/api/config/options
   curl -s -X POST http://localhost:3000/api/ai/image/generate -H "Content-Type: application/json" -d '{}'
   ```
   Verify `/api/health` returns `{"ok":true,...}`, `/api/config/options` reports live integrations & `paidFeatures` all `false`, and `/api/ai/image/generate` returns HTTP `403` (`PAID_FEATURE_DISABLED`).

---

## 4. Android APK & PWA Packaging
- **PWA**: `public/manifest.webmanifest` and `public/sw.js` enable home-screen install and offline UI shell caching in Android Chrome.
- **Capacitor (`capacitor.config.ts`)**: Configured with `appId: 'com.aayushai.app'`, `appName: 'AAYUSH AI'`, and `webDir: 'dist'`.
- **Android Native WebView Shell (`android-native/`)**:
  1. Ensure your backend is deployed over HTTPS (required on Android for Camera and Microphone permissions).
  2. Optionally place Firebase `google-services.json` into `android-native/app/`.
  3. Build Debug APK:
     ```bash
     cd android-native
     gradle assembleDebug -PAAYUSH_WEB_URL=https://your-aayush-ai-domain.web.app
     ```
  4. Build Signed Release APK:
     ```bash
     cd android-native
     gradle assembleRelease -PAAYUSH_WEB_URL=https://your-aayush-ai-domain.web.app
     ```
  See `android-native/README_ANDROID_APK.md` for full permissions (`CAMERA`, `RECORD_AUDIO`, `POST_NOTIFICATIONS`) and ADB install steps.

---

## 5. Creating Clean `AAYUSH-AI.zip`
```bash
zip -r AAYUSH-AI.zip . -x "node_modules/*" ".git/*" "dist/*" ".env" ".env.local" "*.pem" "*.key" "AAYUSH-AI.zip"
```
