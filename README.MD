# EduTrace AI

**Study a lecture or PDF, test what you learned, and turn missed questions into a revision plan.**

[Features](#features) · [Architecture](#architecture) · [Tech stack](#tech-stack) · [Local setup](#local-setup) · [Integrations](#optional-integrations) · [Testing](#testing) · [Troubleshooting](#troubleshooting)

## About the project

EduTrace is a learning platform for independent study and instructor-led classes. Students can choose a section of a video or document, ask questions about it, and follow citations back to the original timestamp or page. Assessment results feed into a learning dashboard, flashcards, and targeted practice.

For example, a student studying SQL can select the pages on joins, ask for a worked explanation, and take a mixed quiz. After grading, they can review missed concepts, practice again, and schedule a revision session in Google Calendar.

## Features

| Area | What you can do |
| --- | --- |
| Material library | Add captioned YouTube videos or text-based PDFs. Preview pages before uploading and reopen recent material from the dashboard. |
| Focused study | Select a time range, page range, or chapter. Read a synchronized transcript, generate a summary, or ask questions with source references. |
| Assessments | Combine multiple-choice, short-answer, long-answer, and scenario questions. Set difficulty, marks, language, and timing for practice or exams. |
| Feedback | Review scores and explanations, revisit past attempts, download a PDF report, and retry missed concepts. |
| Study plans | Build and resume a sequence of study activities that can include explanation, assessment, evaluation, revision, and recommendations. |
| Voice | Speak to the tutor or take a viva using browser speech recognition and synthesis. Text input remains available when speech is unavailable. |
| Learning dashboard | Track seven days of activity, average scores, daily goals, topic mastery, and flashcards due for review. |
| Classrooms | Instructors can share material, publish quizzes, review uncertain grades, and inspect class analytics. Students join using a class code. |
| Rewards | Earn coins from eligible assessments and redeem items in the store. |
| Connections | Import Drive PDFs, schedule confirmed Calendar events, or grant an external assistant scoped access through MCP. |

## Architecture

The browser communicates with Express. Express authenticates users, checks ownership and classroom membership, and sends authorized study material to the private Python service. LangGraph coordinates AI workflows, while Qdrant retrieves relevant passages for grounded answers.

```mermaid
flowchart TB
    Student["Student or instructor"] --> UI["Next.js web app"]
    UI -->|"REST and WebSocket"| API["Express API"]
    Assistant["External MCP assistant"] -->|"Scoped bearer key"| MCP["EduTrace MCP server"]
    MCP --> API

    API --> DB[("MongoDB<br/>Accounts, sources, attempts, progress")]
    API --> Files["Private PDFs<br/>ImageKit or local disk"]
    API --> Queue["BullMQ and Redis<br/>Local fallback for development"]
    API --> Captions["SerpApi<br/>YouTube captions"]
    API -->|"Service token"| AI["FastAPI<br/>LangChain and LangGraph"]
    Queue -->|"Index study material"| AI
    AI --> Gemini["Gemini<br/>Generation and embeddings"]
    AI --> Vectors[("Qdrant<br/>Vectors and passage data")]

    API --> Client["Internal MCP client"]
    Client -->|"In-process transport"| Adapter["Google Workspace adapter"]
    Adapter -->|"Student OAuth"| Drive["Google Drive"]
    Adapter -->|"Confirmed event"| Calendar["Google Calendar"]
```

### Where data lives

- **MongoDB** holds accounts, classroom membership, transcript and page text, summaries, quiz attempts, learning records, and connection metadata.
- **Qdrant** stores embeddings and passage data for retrieval. Local Python runs use embedded storage in `ai-service/.qdrant` by default. Compose uses a separate Qdrant service and volume.
- **PDF storage** holds the original files. Local development can use `backend/.local/documents`. ImageKit is available for private cloud storage.
- **Redis** supports caching and background indexing. The process-local fallback loses queued work and cache entries when Express restarts.

## Tech stack

| Layer | Technologies |
| --- | --- |
| Web | Next.js 16 App Router, React 19, CSS Modules, Radix UI, Lucide, React-PDF, React YouTube |
| API | Node.js, Express 5, Mongoose, JWT, bcryptjs, WebSocket, PDFKit |
| AI | Python 3.11, FastAPI, LangChain, LangGraph, Google Gemini, pypdf |
| Storage and jobs | MongoDB or Atlas, Qdrant, Redis, BullMQ, ImageKit |
| Integrations | SerpApi, Google OAuth 2.0 with PKCE, Drive, Calendar, Model Context Protocol SDK |
| Testing | Node test runner, pytest, Playwright with Chrome, integration smoke scripts |

## Local setup

The commands below use **PowerShell**. Run them from the repository root unless a step says otherwise. Keep existing private environment files when updating an existing checkout.

### 1. Install prerequisites and dependencies

Use Node.js 22 with npm, Python 3.11 with the Windows Python launcher, Git, and either MongoDB Atlas or a local MongoDB server. The included local database launcher requires `mongod` on your PATH. Docker Compose is optional.

```powershell
git clone https://github.com/CodewithMK180105/EduTrace-Ai.git
Set-Location EduTrace-Ai

npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
py -3.11 -m venv ai-service/.venv
ai-service/.venv/Scripts/python.exe -m pip install -r ai-service/requirements-dev.txt
```

### 2. Create local configuration files

```powershell
if (!(Test-Path backend/.env.local)) {
  Copy-Item backend/.env.local.example backend/.env.local
}
if (!(Test-Path ai-service/.env)) {
  Copy-Item ai-service/.env.example ai-service/.env
}
```

Edit the existing entries in each file. Replace all placeholders before starting the services. Keep secrets out of Git, screenshots, and frontend variables.

**Backend — `backend/.env.local`**

```dotenv
EDUTRACE_PORT=5050
EDUTRACE_FRONTEND_URL=http://localhost:3000
EDUTRACE_JWT_SECRET=<unique-random-secret-at-least-32-characters>
EDUTRACE_JWT_EXPIRE=12h
EDUTRACE_FILE_STORAGE=local
EDUTRACE_REDIS_URL=
```

The template defaults to ImageKit and Redis. The settings above select local PDF storage and process-local jobs so you can start without either service. Choose a database in step 3.

**AI service — `ai-service/.env`**

```dotenv
AI_SERVICE_TOKEN=<independent-random-service-token>
GEMINI_API_KEY=<your-gemini-api-key>
```

Keep the model setting from the template unless you need a different supported Gemini model. The API key is required for live generation and embeddings. The offline tests below use simulated model responses.

Express reads `AI_SERVICE_TOKEN` from the AI service file during local development if it is absent from the backend environment. For separate deployments, inject the same service token into both processes and set `AI_SERVICE_URL` on Express. Keep the Gemini key on the Python side.

**Frontend — `frontend/.env.local` (optional)**

The web app defaults to the following public API address. Set it only if you need to override the default.

```dotenv
NEXT_PUBLIC_API_URL=http://127.0.0.1:5050/api
```

### 3. Connect MongoDB

Choose **one** configuration in `backend/.env.local`.

**Option A — Local MongoDB using the included launcher**

Leave the Atlas fields empty. Pick a unique URL-safe password and keep it stable for this database.

```dotenv
EDUTRACE_MONGODB_URI=mongodb://edutrace:<url-safe-password>@127.0.0.1:27018/edutrace_v2
```

Start the isolated instance in its own terminal and leave it running.

```powershell
npm.cmd --prefix backend run db
```

The launcher expects the exact host, port, username, and database shown above. It keeps database files and local administrator credentials under `backend/.local`. If you already run MongoDB, set `EDUTRACE_MONGODB_URI` to your own connection string and skip the launcher.

**Option B — MongoDB Atlas**

Create a database user with read and write access to `edutrace_v2` and allow your development machine's IP in Atlas. Supply the cluster hostname alone and the raw password. Express constructs the URI. A configured Atlas password takes precedence over the local URI.

```dotenv
EDUTRACE_ATLAS_HOST=<cluster-hostname>.mongodb.net
EDUTRACE_ATLAS_USER=<database-user>
EDUTRACE_ATLAS_PASSWORD=<database-password>
```

Verify connectivity and read access from another terminal.

```powershell
npm.cmd --prefix backend run db:check
```

### 4. Start the application

Open three terminals at the repository root.

**Terminal 1 — AI service**

```powershell
ai-service/.venv/Scripts/python.exe -m uvicorn main:app --app-dir ai-service --host 127.0.0.1 --port 8000
```

**Terminal 2 — Express API**

```powershell
npm.cmd --prefix backend run dev
```

**Terminal 3 — Next.js**

```powershell
npm.cmd --prefix frontend run dev
```

Open [EduTrace on localhost](http://localhost:3000), create a student account, and sign in. Restart the affected process after editing environment variables.

| Service | Default address | Access |
| --- | --- | --- |
| Web app | `http://localhost:3000` | Browser |
| Express | `http://127.0.0.1:5050/api` | App API, most routes require a user session |
| FastAPI | `http://127.0.0.1:8000` | Private service, bearer token required for AI routes |

### 5. Verify your first study session

1. Open [Library](http://localhost:3000/personal) and select **PDF document**. Choose a text-based PDF of up to 8 MB and 500 pages. Scanned pages need OCR before import.
2. Navigate the local preview, then select **Upload and read**. Confirm that the document opens and appears in your library.
3. Select a few pages, open **Summary**, and follow a citation back to the source. Ask a question in **Ask AI**.
4. Generate and submit a short quiz. Open [Past results](http://localhost:3000/results) to review the attempt and [Learning](http://localhost:3000/learning) to inspect progress.

Live study requests can send source text and questions to Gemini and consume provider quota. Use a sample document you are comfortable processing.

## Optional integrations

### YouTube

Set `EDUTRACE_SERPAPI_KEY` in `backend/.env.local` to a fresh SerpApi key and restart Express. Paste a captioned video URL into the library. If the transcript provider omits the title, EduTrace uses topic or transcript context and can update the title when the embedded player supplies it.

### Redis and Docker Compose

For Redis-backed jobs, set `EDUTRACE_REDIS_URL=redis://127.0.0.1:6379` in the backend file, then run the following command before starting Express.

```powershell
docker compose up -d redis
```

To run the AI service and its Qdrant dependency in Docker instead of Terminal 1, use the following command. Stop any local process occupying port 8000 first.

```powershell
docker compose up -d --build ai-service
```

Compose does not start the frontend, Express, or MongoDB. Switching between embedded Qdrant and Compose uses different vector storage.

### ImageKit

For private cloud PDFs, set `EDUTRACE_FILE_STORAGE=imagekit`, `EDUTRACE_IMAGEKIT_URL_ENDPOINT`, and `EDUTRACE_IMAGEKIT_PRIVATE_KEY` in the backend file. Changing storage affects new uploads. Keep the original storage available for existing files.

### Google Drive and Calendar

1. Enable Drive and Calendar in the same Google Cloud project. Configure the OAuth audience and add permitted test accounts while the app is in testing.
2. Create a web OAuth client with the exact local callback below. Set these values in `backend/.env.local`.
3. Generate a separate random 32-byte encryption key encoded as 64 hexadecimal characters. Keep it stable across backend restarts.

```dotenv
EDUTRACE_GOOGLE_CLIENT_ID=<web-client-id>
EDUTRACE_GOOGLE_CLIENT_SECRET=<web-client-secret>
EDUTRACE_GOOGLE_REDIRECT_URI=http://127.0.0.1:5050/api/integrations/google/callback
EDUTRACE_GOOGLE_TOKEN_KEY=<64-hex-characters>
```

Open [Connections](http://localhost:3000/connections) as a student. Select Drive, Calendar, or both, then choose **Connect Google**. Use the same browser tab and frontend origin throughout sign-in. Search Drive by the beginning of a PDF filename or filter by ownership. Calendar events require a preview and confirmation before insertion into the primary calendar.

Disconnecting removes local access and requests Google revocation. Imported files and previously created events remain.

### MCP assistant access

An external assistant can connect to EduTrace through **Streamable HTTP** at `http://127.0.0.1:5050/api/mcp`. In **Connections → Assistant keys**, name the assistant and grant only the scopes it needs.

| Scope | Available tools |
| --- | --- |
| Materials | `list_sources`, `search_material`, `get_summary` |
| Progress | `get_results`, `get_progress`, `weak_topics`, `generate_flashcards` |
| Create | `generate_assessment`, `create_study_plan` |

Configure the client to send `Authorization: Bearer <assistant-key>`. The key is displayed once, expires after 30 days, and can be revoked. Creation permission allows the assistant to save activities and use generation quota. A remote assistant needs a reachable HTTPS endpoint. Google integrations use their own OAuth connection and do not require an assistant key.

## Testing

Run these commands from the repository root. The browser suite requires Chrome and starts the production frontend on port 3194.

| Check | Command |
| --- | --- |
| Backend unit tests | `npm.cmd --prefix backend test` |
| Python tests | `ai-service/.venv/Scripts/python.exe -m pytest ai-service -q` |
| Offline AI workflow | `ai-service/.venv/Scripts/python.exe ai-service/smoke.py` |
| Document and integration fixtures, requires local `mongod` | `ai-service/.venv/Scripts/python.exe ai-service/smoke.py --documents` |
| Production frontend build | `npm.cmd --prefix frontend run build` |
| Browser tests after building | `npm.cmd --prefix frontend run test:ui` |

The fixture runs exercise application behavior with synthetic material and simulated provider responses. They do not establish that live credentials, quotas, or Google consent work. An optional `--live` run of `ai-service/smoke.py` sends synthetic content to Gemini and may incur charges.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Browser network or CORS error | Confirm Express is running, the frontend API URL ends in `/api`, and the browser origin matches `EDUTRACE_FRONTEND_URL`. |
| Database connection fails | Run `db:check`. Check the local process or Atlas IP access list and database credentials. Clear unused Atlas settings when switching to local MongoDB. |
| AI request fails | Check port 8000, the shared service token, and Gemini key, model access, and quota. The authenticated `GET /ai/health` route reports key presence only. |
| PDF upload fails | Check the file size, page limit, and readable text. For local development explicitly set `EDUTRACE_FILE_STORAGE=local`. |
| YouTube captions unavailable | Check the video has captions and the SerpApi key has available quota. |
| Google returns 403 during consent | Verify that the selected account is a test user in the project that owns the OAuth client. |
| Google redirect fails | Check the full callback URI, including the host, port, and path. Open the frontend using `localhost:3000` for the default setup. |
| Voice input unavailable | Check browser speech support and microphone permission, or continue with text. |

## Repository guide

| Path | Purpose |
| --- | --- |
| [frontend/src](frontend/src/) | Next.js routes, shared components, account state, and API client |
| [backend](backend/) | Express routes, controllers, data models, integrations, jobs, and scripts |
| [ai-service](ai-service/README.md) | AI setup, retrieval, workflow behavior, and private HTTP contract |
| [docker-compose.yml](docker-compose.yml) | Optional Redis, FastAPI, and Qdrant services |
| [PHASE.md](PHASE.md) | Roadmap, delivery status, and verification notes |
| [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) | Development context and operational details |
| [DECISIONS.md](DECISIONS.md) | Design decisions and trade-offs |

Built by **Team AI Bytes** for **Hackverse 2k26**.
