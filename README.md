# Taleeq | طليق

Taleeq is a bilingual web app for rehearsing job interviews and presentations. It opens in Arabic with a right-to-left layout and supports English.

[Open the live site](https://rama53.github.io/TALEEK/)

## Features

| Practice mode | What you can do |
| --- | --- |
| Job interview | Choose the interview option, enter a job title and optional job description and attach a PDF or DOCX CV. Practice with AI-generated questions, spoken prompts, and AI feedback on your answers when the providers are configured. |
| Presentation | Rehearse with a small or large virtual audience, attach a PDF or PPTX, and practice answering audience questions. Review feedback based on your transcript or answers using AI. |

Practice sessions include a timer and browser microphone and camera controls. Speech recognition depends on browser support and may send audio to the browser's speech service. Signed-in users can review their five most recent completed sessions, interview score progress, saved reports, and available recordings.

### AI assessment criteria

- Interview feedback adapts [OPM structured interviews](https://www.opm.gov/policy-data-oversight/assessment-and-selection/structured-interviews/). The reviewer identifies the competency from the question and its interviewer role, then rates the answer against that role's behavioral anchors on a 1–5 scale. HR focuses on communication, collaboration, and ownership. The technical interviewer focuses on accuracy, problem solving, and verification. The hiring manager focuses on priorities, judgment, and coordination. Questions about past experience use STAR (Situation, Task, Action, Result) to identify evidence.
- Taleeq averages assessable ratings within each role and converts the average to 0–100, with levels 1, 2, 3, 4, and 5 corresponding to 0, 25, 50, 75, and 100. The overall score is the equally weighted average of displayed role scores, rounded to a whole number. Blank or unassessable answers receive no rating. Roles without ratings are excluded from the overall score.
- Presentation review adapts the AAC&U Oral Communication VALUE Rubric's central message, organization, supporting material, and language dimensions for transcript-based coaching. Taleeq reports a 0–100 practice score for the presentation and separate written feedback for the audience answer. [AAC&U VALUE rubrics](https://www.aacu.org/initiatives/value-initiative/value-rubrics)

## Technologies

| Technology | How Taleeq uses it |
| --- | --- |
| Next.js App Router, React, and TypeScript | Next.js defines the login and dashboard routes and builds the static frontend. React manages account state and interactive practice sessions. The interview progress chart uses React, CSS, and inline SVG. |
| Tailwind CSS 4 and PostCSS | Tailwind provides utility classes and theme tokens. The PostCSS plugin builds the stylesheet. |
| shadcn/ui, Base UI, and class utilities | The shared UI uses shadcn styles and a Base UI button primitive. Class Variance Authority defines button variants, while `clsx` and `tailwind-merge` combine utility classes. |
| Lucide and Fontsource | Lucide supplies interface icons. Fontsource bundles Aref Ruqaa and IBM Plex Sans Arabic with the app. |
| Web Speech API | `SpeechRecognition` turns microphone input into a live transcript in supported browsers. `speechSynthesis` provides a fallback voice for interviewer and audience questions. |
| MediaDevices, Web Audio API, and MediaRecorder | MediaDevices opens the camera and microphone and captures the selected browser tab when recording. Web Audio analyzes voice pitch, plays room ambience, and mixes microphone and tab audio. MediaRecorder encodes recordings as WebM or MP4, depending on browser support. The practice room also uses the Fullscreen API. |
| MediaPipe Tasks Vision and WebAssembly | Face Landmarker and Pose Landmarker analyze sampled webcam frames in the browser for feedback on framing, head movement, and body movement. The WASM runtime loads from jsDelivr, and the model files load from Google Cloud Storage. |
| PDF.js, JSZip, and DOMParser | PDF.js extracts text from PDFs with a worker loaded from jsDelivr. JSZip opens DOCX and PPTX archives, and DOMParser reads the text from their Office Open XML files. |
| Python, FastAPI, Pydantic, and Uvicorn | FastAPI exposes the session, AI, and speech endpoints. Pydantic validates requests and structured AI responses. Uvicorn runs the API. |
| Groq and Google Gemini | The API uses Groq's Python SDK for interview questions, interview scoring and feedback, and presentation questions and reviews. The default Groq models are GPT-OSS 20B for interview questions and presentation tasks and GPT-OSS 120B for interview feedback. The interview routes can use Gemini through Google's REST API when Groq is unavailable and Gemini is configured. |
| ElevenLabs | The API sends interviewer prompt text to ElevenLabs and returns MP3 audio to the browser. The audience also has prerecorded prompts bundled with the frontend. |
| Supabase Auth, PostgreSQL, and Storage | Supabase Auth handles email/password sign-in. FastAPI uses Supabase's PostgREST data API to manage practice sessions under the user's access token. PostgreSQL row-level security enforces ownership, and Supabase Storage holds recordings in a private bucket with signed playback URLs. |
| GitHub Actions, GitHub Pages, and Render | Actions builds and type-checks the Next.js static export. GitHub Pages hosts the frontend, and the workflow points to the FastAPI service hosted on Render. |
| Vercel Web Analytics | The root layout includes the analytics component in production builds when the Pages base-path setting is absent. |

### Where practice data goes

- **In the browser** — Taleeq extracts attachment text, samples camera landmarks and voice pitch, and applies TypeScript rules for transcript feedback and slide coverage. The browser keeps the language preference in local storage and the signed-in account in session storage.
- **Through FastAPI** — When a practice feature requests AI, the relevant transcript, interview context, or extracted document text goes to FastAPI and the configured model provider. The browser can still provide rule-based follow-up questions and feedback. Interviewer speech requests send prompt text to ElevenLabs through FastAPI.
- **In Supabase** — FastAPI saves session history, reports, and interview scores. When a user saves a recording, the browser uploads it directly to the private Supabase Storage bucket and requests a signed URL for playback.

## Development

Use Node.js 24 with Corepack, and Python 3.12 for the backend. Run these commands from the repository root.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Open `http://localhost:3000`. With no frontend environment variables, the login page renders and displays a configuration message. A configured Supabase project and a test account are required to enter the dashboard.

### Frontend configuration

Set these variables in a local, ignored `.env.local` file or in your environment before starting or building Next.js.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_TALEEQ_API_URL` | Use `http://127.0.0.1:8000` for the local API. The Pages workflow uses `https://taleeq-api.onrender.com`. |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL. The Pages workflow uses `https://lkctvdovnfnmoxedmqyf.supabase.co`. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The publishable key for the same project. Next.js embeds this value in browser code, so use only the publishable key. |

### Local API

```sh
python3 -m venv ../.taleek-venv
../.taleek-venv/bin/python -m pip install -r backend/requirements.txt
PYTHONDONTWRITEBYTECODE=1 ../.taleek-venv/bin/python -m uvicorn main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Set backend variables in the shell or your deployment settings before launching Uvicorn.

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Connect the API to the same Supabase project as the frontend. Required for authenticated routes. |
| `TALEEQ_FRONTEND_ORIGINS` | Comma-separated frontend origins. Defaults to `http://localhost:3000,http://127.0.0.1:3000`. |
| `GROQ_API_KEY` | Enables presentation AI and can also handle interview questions and feedback. Use `GROQ_QUESTION_MODEL`, `GROQ_FEEDBACK_MODEL`, or `TALEEK_PRESENTATION_GROQ_MODEL` to override the respective models. |
| `GEMINI_API_KEY` | Enables Gemini for interview AI. Use `GEMINI_MODEL` to override the model. |
| `ELEVENLABS_API_KEY` | Enables spoken interviewer prompts. |

Keep provider keys on the backend. For isolated local API testing, `TALEEQ_AI_LOCAL_TEST=1` and `TALEEQ_TTS_LOCAL_TEST=1` skip sign-in for their respective routes. Requests still require the corresponding provider keys. Keep both flags off in shared and deployed environments.

The API exposes health and OpenAPI endpoints at `/health` and `/openapi.json`. Interactive API docs are at `/docs`.

### Supabase

Use a Supabase project with email/password authentication and an authorized test account. The SQL files assume an existing `public.practice_sessions` table with `id`, `user_id`, `practice_type`, `ended_at`, and `report` columns and owner policies for authenticated users. The repository includes SQL updates for that schema.

| SQL file | Purpose |
| --- | --- |
| [practice-session-scores.sql](supabase/practice-session-scores.sql) | Adds the interview score column and its constraints, ownership restrictions, and a recent-session index. |
| [session-recordings.sql](supabase/session-recordings.sql) | Grants authenticated report updates and configures a private recording bucket with owner-only access. |

### Cloud environment

The Codex Cloud setup draft includes dependency installation and startup instructions for the existing checkout at `/workspace/TALEEK`. Review the draft in environment settings and supply `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` before testing sign-in. The draft allows the hosted API and the Supabase project used by GitHub Pages.

### Checks

```sh
curl --fail http://127.0.0.1:8000/health
NEXT_PUBLIC_GITHUB_PAGES_BASE_PATH=/TALEEK corepack pnpm build
corepack pnpm exec tsc --noEmit
```

The health endpoint returns `{"status":"ok"}`. The Pages build produces the static site in `out/`. For a full-stack check, sign in with a test account, complete a practice session, and verify it appears in Recent Sessions.

## GitHub Pages

In the GitHub repository, open **Settings → Pages** and select **GitHub Actions** under **Build and deployment → Source**. Set the repository Actions variable `SUPABASE_PUBLISHABLE_KEY` to the project's publishable key.

Pushes to `main` deploy automatically. You can also trigger deployment manually under **Actions → Deploy to GitHub Pages → Run workflow**. The workflow reads the Pages base path from GitHub, builds and type-checks the frontend, then publishes the static export from `out/`. The FastAPI backend is deployed separately. If its URL or the Supabase project changes, update the workflow's frontend variables and the API's allowed frontend origins.

## Repository layout

| Path | Contents |
| --- | --- |
| `app/` | Next.js routes, login, dashboard, and practice interfaces |
| `components/` and `lib/` | Shared UI, file parsing, analysis, and API clients |
| `backend/` | FastAPI application and Python dependencies |
| `supabase/` | Database and storage SQL |
| `public/` | Images, video, audio, and icons |
| `.github/workflows/pages.yml` | GitHub Pages build and deployment |

## License

All rights reserved. Use of TALEEK's original source code and assets requires prior written permission from the applicable copyright holder. See [LICENSE](LICENSE).
