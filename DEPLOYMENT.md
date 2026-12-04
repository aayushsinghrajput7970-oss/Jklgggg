# AAYUSH AI — Free Render Deployment, Android Mobile Guide & Packaging

## 1. Architecture Summary

AAYUSH AI runs as a unified Express + Vite SPA server (`server.ts` on Node.js 22+) listening on `0.0.0.0:$PORT` (defaults to `3000` locally; Render automatically assigns `PORT`):
- **Same-Origin Full-Stack**: Express serves the built React SPA (`dist/`), `/api/*` endpoints, `/api/health`, and `/ws/live` WebSockets from one origin—no separate backend CORS setup needed when hosted on Render.
- **Server-Side AI Security**: `GEMINI_API_KEY` stays strictly in backend `process.env` and is never exposed in frontend code.
- **Zero-Billing Protection**: Paid AI models (`imageGen`, `videoGen`, `musicGen`, `proReasoning`) are disabled permanently unless explicitly enabled on the server (`AAYUSH_ENABLE_PAID_MODELS=false` by default). No Groq, OpenRouter, OpenAI, ElevenLabs, Replicate, or paid keys are required.

---

## 2. Environment Variables (Zero Paid Services, Zero Credit Card)

Configure only these in **Render → Environment**:

| Variable | Required? | Value |
|---|---|---|
| `GEMINI_API_KEY` | **Required** (for AI Chat & Voice) | Your free Google AI Studio key from `https://aistudio.google.com/apikey` |
| `AAYUSH_ENABLE_PAID_MODELS` | Safe default | `false` |
| `NODE_ENV` | Auto-set by `render.yaml` | `production` |
| `NODE_VERSION` | Auto-set by `render.yaml` | `22` |

All other variables (`PORT`, `SESSION_SECRET`, `RENDER_EXTERNAL_URL`, `ALLOWED_ORIGINS`, rate limits, concurrency) use safe automatic defaults.

---

## 3. Free Render Deployment Guide (Android Mobile Step-by-Step)

You can deploy the full website completely free with **no credit card and no Google Cloud billing** using Android Chrome:

### Step 1 — Download the Updated Project ZIP
1. Download `AAYUSH-AI-FULL-SOURCE.zip` (contains frontend `src/`, backend `server.ts` & `server/`, `render.yaml`, `package.json`, `firebase.json`, `firestore.rules`, and this guide; excludes `node_modules` and secrets).
2. Extract the ZIP on your Android phone (using **Files by Google** or **ZArchiver**).

### Step 2 — Upload Code to a Free GitHub Repository
1. Open Chrome on Android and sign in at **`https://github.com`** (create a free account if needed).
2. Tap **`+`** (top-right) → **New repository** → name it `aayush-ai` → select **Public** or **Private** → tap **Create repository**.
3. On the new repository page, tap **uploading an existing file** (enable Chrome **Desktop site** if hidden).
4. Upload the extracted project files/folders (make sure `render.yaml`, `package.json`, `server.ts`, `src/`, `server/`, `public/`, `firebase-applet-config.json`, `index.html`, `vite.config.ts`, `tsconfig.json` are at the repository root—**do not** upload `node_modules/` or `.env`).
5. Tap **Commit changes**.

### Step 3 — Deploy Free on Render
1. Open **`https://dashboard.render.com`** in Android Chrome and sign in with **GitHub** (Free plan — no credit card required).
2. Option A (Fastest — uses `render.yaml`):
   - Tap **New +** → **Blueprint** → select your `aayush-ai` repository → tap **Connect**.
   - Render reads `render.yaml` automatically (`plan: free`, Node 22, build command `npm install --include=dev && npm run build`, start command `npm start`, health check `/api/health`).
3. Option B (Manual Web Service):
   - Tap **New +** → **Web Service** → select `aayush-ai`.
   - **Runtime**: `Node`
   - **Instance Type**: **Free ($0/month)**
   - **Build Command**: `npm install --include=dev && npm run build`
   - **Start Command**: `npm start`
4. In the **Environment Variables** step:
   - Set **`GEMINI_API_KEY`** = your free Google AI Studio key (kept backend-only)
   - Confirm **`AAYUSH_ENABLE_PAID_MODELS`** = **`false`**
5. Tap **Create Blueprint** / **Deploy Web Service** and wait 2–4 minutes until status says **Live**.
6. Copy your public Render URL (example: `https://aayush-ai.onrender.com`).

### Step 4 — Authorize Your Render Domain in Firebase (Required for Google & Email Login)
1. Open **`https://console.firebase.google.com`** on Android Chrome → select project **`gen-lang-client-0760621567`**.
2. Go to **Authentication** → **Settings** → **Authorized domains** → tap **Add domain**.
3. Enter your Render hostname without `https://` (for example: `aayush-ai.onrender.com`) and tap **Add**.
4. In **Authentication → Sign-in method**, confirm **Google** and **Email/Password** are enabled.

### Step 5 — Verify Live Endpoints
1. Open `https://<your-service>.onrender.com/api/health` → confirm HTTP `200` with `"ok":true` and `"paidGates":{"serverEnvEnabled":false,...}`.
2. Open `https://<your-service>.onrender.com` → test **Google Sign-In**, **AI Chat**, and **Live Voice** (note: Render Free instances sleep after 15 minutes of inactivity and wake in ~30–50 seconds on the first visit).

---

## 4. Optional: Separate Frontend (Netlify) + Free Render Backend

If you also want to keep `https://golden-shortbread-640f21.netlify.app` connected to your free Render backend:
1. In Netlify **Site configuration → Environment variables**, set:
   - `VITE_API_BASE_URL` = `https://<your-service>.onrender.com` *(never put `GEMINI_API_KEY` in `VITE_*`)*
2. Trigger **Deploys → Trigger deploy → Clear cache and deploy site** on Netlify.
3. Authorize `golden-shortbread-640f21.netlify.app` in **Firebase Console → Authentication → Settings → Authorized domains** (`server.ts` already permits `golden-shortbread-640f21.netlify.app` in CORS).

---

## 5. Local Verification & Source Archive

```bash
npm install --include=dev
npx tsc --noEmit
npm run build
NODE_ENV=production PORT=3000 GEMINI_API_KEY=your_key AAYUSH_ENABLE_PAID_MODELS=false npm start
```
