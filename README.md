# Taleeq | طليق

Taleeq is a bilingual web app for rehearsing job interviews and presentations. It opens in Arabic with a right-to-left layout and supports English.

[Open the live site](https://rama53.github.io/TALEEK/)

## Features

| Practice mode | What you can do |
| --- | --- |
| Job interview | Choose a personal or technical interview, enter a job title and optional job description, attach a PDF or DOCX CV, and select one to three interviewers. Practice with AI-generated questions, spoken prompts, and feedback on your answers when the providers are configured. |
| Presentation | Rehearse with a small or large virtual audience, attach a PDF or PPTX, and practice answering audience questions. Review feedback based on your transcript or answers when AI is configured. |

Practice sessions include a timer and browser microphone and camera controls. Speech recognition depends on browser support and may send audio to the browser's speech service. Signed-in users can review their five most recent completed sessions, interview score progress, saved reports, and available recordings.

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
