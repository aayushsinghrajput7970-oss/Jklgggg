# AAYUSH AI — Complete AI Super Platform (Free-First Edition)

AAYUSH AI is a full-stack, mobile-first AI Super Platform built with **React 19, TypeScript, Tailwind CSS v4, Three.js WebGL, Express, WebSockets, Firebase Auth + Cloud Firestore, and server-side `@google/genai`**. It features a dark purple, black, and violet aesthetic with Light/Dark mode, collapsible sidebar navigation, original AAYUSH AI branding, multilingual support (**English**, **Hindi**, **Hinglish**, **Bhojpuri**), and strict **Free-First Spark** quota protections.

---

## Core Modules & Studios
- **AI Chat**: Streaming Gemini SSE responses (`gemini-4-hydrogen` / `gemini-3.1-flash-lite`), HTTP 503 auto-retry + fallback model switch, 11 built-in + Firestore custom personalities, rename/edit/regenerate/copy, `.MD`/`.TXT`/`.JSON` export, search, and image/file attachments.
- **AI Live Voice**: Bidirectional 16 kHz microphone input and 24 kHz PCM voice output (`gemini-3.8-live`) with 5 voices, mute, volume control, Web Speech dictation helper, and `.MD` transcript download.
- **AI Video Call**: Real-time camera frame understanding (1 FPS JPEG) + microphone audio + spoken AI responses with auto-saved call transcript history.
- **AI Image Studio**: Free multimodal image understanding, canvas editor (sharpen/enhance, chroma-key background removal, PNG/WebP/JPEG compression), logo/thumbnail/poster maker, and character/prompt designer; paid cloud image generation stays gated.
- **AI Video Studio**: Free storyboard & video prompt engineering, AI `.SRT` subtitle generator & frame summarizer, and local canvas `.WebM` motion card exporter; paid cloud video generation stays gated.
- **AI Audio Studio**: Single & dual-speaker WAV Text-to-Speech, podcast script maker, Speech-to-Text transcription, audio analysis, and local Web Audio SFX synthesizer; paid Lyria music generation stays gated.
- **AI Coding & 3D Studio**: Live HTML/CSS/JS preview, HTML5 2D game generator, App Blueprint planner, Python mode, interactive **Three.js WebGL 3D Inspector**, project save/load (`user_projects`), and ZIP export.
- **AI Document Studio**: PDF, DOCX (`JSZip` XML), XLSX (`JSZip` XML), TXT, and OCR scan analysis plus resume/invoice/e-book drafting and instant HTML/TXT/JSON/CSV converter.
- **AI Data Analyst**: CSV & `.xlsx` spreadsheet upload, sortable data table, numeric KPI summary (`min`, `max`, `avg`, `sum`), interactive SVG Bar/Line/Pie charts, and Gemini insights.
- **AI Learning**: Step-by-step AI Tutor, Math Solver, Science Lab, Study Planner, auto-graded MCQ Quizzes, Flashcards, Practice Tests, and Translation with progress saving.
- **Business & Creator Tools**: Business Planner, Marketing & SEO, Budget Estimator (with estimate disclaimer), Social/Email Writer, Support Replies, Daily Life Tools, Interactive SVG Mind Maps, Mermaid Flowcharts, Presentation Slide Decks, and Story/Character Creators.
- **AI Agents, Workflows & Notifications**: Custom AI Agents with tool permissions & launch confirmation modals, multi-step Workflows, browser alerts, Firestore Notifications Center, and `.ICS` calendar export.
- **Community Hub, Plugin Store & Owner Admin Console**: Published templates/prompts with likes, comments, abuse reporting & author blocking; live integration status matrix; and owner-only Admin Console (`users`, `platform_config`, `abuse_reports` moderation, `support_tickets`, health & logs).

---

## Local Development & Verification
1. **Requirements**: Node.js 20+ (`npm` or `bun`).
2. **Install dependencies**:
   ```bash
   npm install
   ```
3. **Environment variables**:
   ```bash
   cp .env.example .env
   ```
   Set `GEMINI_API_KEY` inside `.env` (server-side only — never prefix with `VITE_`).
4. **Start full-stack server (port 3000)**:
   ```bash
   npm run dev
   ```
5. **Typecheck & Production Build**:
   ```bash
   npm run lint && npm run build
   NODE_ENV=production npm start
   ```
6. **Deploy Firebase Hosting & Firestore Rules**:
   ```bash
   firebase deploy --only hosting,firestore:rules
   ```
7. **Package clean source archive (`AAYUSH-AI.zip`)**:
   ```bash
   zip -r AAYUSH-AI.zip . -x "node_modules/*" ".git/*" "dist/*" ".env" ".env.local" "*.pem" "*.key" "AAYUSH-AI.zip"
   ```

See `docs/SETUP_AND_DEPLOYMENT.md` and `android-native/README_ANDROID_APK.md` for full status matrices, testing instructions, and Android APK packaging.
