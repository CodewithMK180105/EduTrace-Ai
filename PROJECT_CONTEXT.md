# EduTrace AI project context

EduTrace supports YouTube lectures, text PDFs, summaries, contextual chat, selected-content assessments, instructor review, reports and rewards.

**External API policy.** Ask the user before adding or reactivating any external service API. Ignore legacy credentials. Approved services include Gemini, SerpApi transcripts, MongoDB Atlas, local Redis and a new ImageKit account for private PDFs. Legacy credentials remain excluded. See [project instructions](AGENTS.md).

## Current state

**Phase 7 personalized and adaptive learning is implemented. Phase 8A is implemented. Phase 8B Google Drive and Calendar are implemented with live verification pending. Phase 3 is implemented in Personal Learning. A live SerpApi request returned 402 captions. The fresh development database is separate from the old data. Phase 0 remains open.** Use [PHASE.md](PHASE.md) for the completion checklist and [DECISIONS.md](DECISIONS.md) for architectural decisions. Update this summary when implementation, verification, or the next priority changes.

| Area | Current implementation |
| --- | --- |
| Frontend | Next.js and React in [frontend](frontend/). The [Axios client](frontend/src/lib/api.js) calls Express. |
| Backend | [Express server](backend/server.js), MongoDB via Mongoose, and JWT authentication. |
| AI workflows | The [Express client](backend/services/aiClient.js) calls a private [FastAPI service](ai-service/README.md). LangGraph coordinates summaries, chat, MCQs and written question generation. LangChain also calls Gemini for structured rubric grading. SerpApi extraction reads only EDUTRACE_SERPAPI_KEY from backend/.env.local or the process environment. No active n8n calls remain. |
| Knowledge base | [LearningSource](backend/models/LearningSource.js) reuses video IDs. [Retrieval](ai-service/retrieval.py) uses Gemini embeddings and Qdrant. The latest conversation and timestamp links load from the authenticated history endpoint. |
| Documents and scope | Private PDFs up to 8 MB, 500 pages and 500,000 extracted characters. Use the text panel to highlight passages. Summaries, chat and quizzes accept page lists, detected chapter ranges, highlighted text or complete timestamped captions. Selection-specific chats are separate. |
| Access controls | [Classroom routes](backend/routes/classroom.js) and [quiz routes](backend/routes/quiz.js) use shared authorization middleware. |
| Known product gaps | Classroom pages use saved data. Instructors can open the original lecture, but a dedicated video editing page is still pending. |

## Verification

The latest local checks passed 38 backend tests, 48 Python tests, 19 Chrome UI tests, the Next.js production build, Docker Compose configuration validation, and the [offline smoke test](ai-service/smoke.py). The smoke test runs Express and FastAPI over HTTP, with a synthetic transcript, simulated model, and in-memory persistence. It covers submission through grading and rewards.

The live Gemini run also passed summary generation, two chat turns, quiz generation, grading, rewards and results with synthetic content and in-memory persistence. A live [retrieval check](ai-service/check_retrieval.py) cited 01:12:00 on a synthetic 90-minute timeline and rejected an unrelated question. A [disposable MongoDB check](backend/scripts/checkSources.js) verified repeatable backfill, quiz references, personal and classroom history isolation, and enrollment revocation. A live YouTube transcript was retrieved separately. Docker container startup remains unverified. Application data was not bulk migrated. See the [service instructions](ai-service/README.md) for setup and testing. The supported quiz flow starts in Personal Learning. The legacy /test page still references an unrelated missing endpoint.

The Phase 3 document smoke test used real Gemini, a generated two-page PDF, embedded Qdrant and an isolated MongoDB. It checked owner-only file access, OCR guidance, chapter detection, summary and chat evidence, session separation, page-linked questions, passage selection and deletion. The video interval test uses a synthetic transcript. The later browser tests use simulated accounts and responses.

## Local storage and configuration

The backend selects MongoDB Atlas for edutrace_v2. Live authentication, reads, registration, sign-in, profile access, private PDF storage and deletion passed. The Atlas smoke test used a synthetic document, simulated Gemini outputs and in-memory Qdrant. It verified cleanup of the temporary records. No existing data was migrated.

The local MongoDB launcher is optional while Atlas is selected. Express runs on port 5050. The frontend defaults to http://127.0.0.1:5050/api. New accounts are required because old user data was not imported. Embedded Qdrant remains the development vector store. No Pinecone account or credentials are required. The launcher passed first-run and repeat authentication checks. Login and profile access passed with isolated fixture users.

## Interface

Global design tokens live in [globals.css](frontend/src/app/globals.css). Shared components include [buttons and loaders](frontend/src/components/ui/Button.js), [dialogs](frontend/src/components/ui/Modal.js) and [theme and confirmations](frontend/src/components/ui/Interface.js). The homepage includes a sample lesson with local interactions. Instructor analytics reads MongoDB through the existing class owner route. The disposable database check verifies score changes after review.

Run `npm.cmd --prefix frontend run build` then `npm.cmd --prefix frontend run test:ui`. Ten Playwright cases passed for result history, legacy links, PDF paging, the public lesson, signup confirmation, network errors, persistent theme, keyboard dialog cancellation, study navigation, instructor tools, assessment submission, reports, rewards and analytics. Chrome used fixture API responses for signed-in pages. The checks do not establish live provider availability or motion quality. No additional provider was introduced.

### Signup connection checks

Express must be running on the configured API port. The local backend connected to Atlas on port 5050. The signup preflight allowed http://localhost:3000 with HTTP 204. Chrome reached the protected profile endpoint and received the expected anonymous HTTP 401. No live registration was submitted. The browser test intercepts the signup POST to simulate a connection failure.

## Playback, session and chat stabilization

A headless Chrome component fixture used synthetic captions, a placeholder player and simulated HTTP responses. At 744 and 1280 CSS pixels the player and transcript stayed alongside each other. At 542 pixels they stacked. Advancing 55 captions moved only the transcript. The fixture also verified startup 401 cleanup, a retained question after a 429 response and a successful streamed retry. This did not use a learner account.

The live synthetic video smoke test passed Gemini summary, multi-turn and streaming chat, citations and selected-interval questions. A separate live document run recovered from a Gemini 503 during summary and passed chat, but stopped during written question generation after repeated provider 503 responses. The original browser request did not record the upstream status. The offline document suite passed.

## Assessment history

Open Results in the navigation or Dashboard → Past results. The list uses authenticated GET /api/quiz/history, sorted by completion time. Search by assessment or classroom and filter by personal or classroom activity. Reports at /results/[quizId]?attemptId=… use the existing protected read and PDF download endpoints. Old /personal/quiz/[quizId]/results links redirect with the query preserved.

The original local route returned Next.js 404 before the report request. The redirect now reaches HTTP 200. Development Chrome rendered a simulated grade and opened the history page. No personal grades were read. Separate temporary database checks covered completed attempts, instructor updates, deletion and enrollment revocation.

## Phase 4 assessments

The shared builder supports 1–25 questions with up to 10 written responses. Choose short, long or scenario prompts, MCQ and written weights, difficulty, Bloom’s level, language and timing. Exams require a 1–180 minute timer. Practice allows untimed attempts. Students resume a saved draft or open their completed result. The server uses the last saved draft after expiry.

The [assessment service](backend/services/assessment.js) computes scores, section marks and topic accuracy. The classroom owner can review uncertain grades first, correct marks and compare instructor decisions against the original AI marks. Personal results flag uncertainty for self-review. Downloadable reports use the server-side PDF generator.

- Offline checks use `npm.cmd --prefix backend test`, `ai-service/.venv/Scripts/python.exe -m pytest ai-service -q` and `ai-service/.venv/Scripts/python.exe ai-service/smoke.py --documents`. The document run uses disposable MongoDB, a synthetic PDF and a simulated model. The classroom fixture covers simultaneous starts and submissions, expiry, private grading data, review access, correction and one-time rewards.
- Live Gemini checks passed with `ai-service/.venv/Scripts/python.exe ai-service/check_assessment.py` and `ai-service/.venv/Scripts/python.exe ai-service/smoke.py --assessment --live`. The latter uses Express, FastAPI, local PDF storage and temporary MongoDB. Both use synthetic content. The broader `--documents --live` run hit GoogleAPIError during chat and, on retry, summary. No provider change was made.
- No independent human calibration dataset or manual browser walkthrough was used. Instructor comparisons are functional tests only. Previous Atlas and ImageKit checks remain separate.

## Phase 3.5 verification

A live Gemini test streamed previews and returned cited answers on synthetic content. Redis in WSL and the offline fallback both indexed a generated PDF before chat with simulated AI and temporary persistence. The Redis test checked cache creation and deletion. Docker Desktop was stopped. See [measurements](PHASE.md#measurements-and-verification).

The earlier Atlas PDF test predates the storage change. Alongside local disk and mocked ImageKit tests, `node backend/scripts/checkImageKit.js` passed against the new account. It uploaded a private synthetic PDF, verified a byte-for-byte match over a signed download and deleted the file. This tested the storage adapter directly. No historical files were moved.

## Remaining Phase 0 work

1. Revoke any exposed provider credentials at their source. The old environment file was removed from the Git index. Its history was not rewritten. The new ignored backend/.env.local contains fresh database and JWT settings and the newly supplied SerpApi key.
2. Document API contracts and extend regression coverage across authentication, learning, assessment, and reward flows.
3. Centralize configuration, input validation, error handling, and rate limits.

Phase 0 remains open pending these checks. Phase 1 proceeded with the required FastAPI, Docker Compose and authenticated client work brought forward.

## Study notes and PDF reading

Restart FastAPI, Express and the frontend after updating. Open Library, choose a material and select Summary. Use Generate detailed summary once on older brief summaries. Whole-material notes are saved. A page range, highlighted passage or video interval produces separate notes. PDF mode renders the original one page at a time. Text mode supports passage selection.

## Phase 5.1 supervisor

The private FastAPI service now routes generation, streaming chat and grading through [supervisor.py](ai-service/supervisor.py). Restart that service after updating. Express now exposes free-text planning to authenticated users. It does not yet execute sequences or save sessions. The Python tests and both offline smoke suites cover local behavior. One live Gemini check verified a synthetic three-step plan. No frontend changes were needed.

## Phase 5.2 specialists

Restart Express and FastAPI. The [agent API](ai-service/README.md) accepts a plan request and individual actions. Tutor and assessment generation use personal materials. Evaluation uses the existing submission transaction and reward checks. Revision and coaching read completed personal or classroom attempts after access checks. They do not save sessions or issue rewards. The Phase 5.2 run passed 29 backend and 41 Python tests and both offline smoke suites. Live Gemini checks used a synthetic queue item for revision and coaching. Browser checks predate this backend-only phase.

## Phase 5.3 workflow checkpoints

Restart Express. Use the [workflow endpoints](ai-service/README.md#persistent-study-workflows) under /api/personal/workflows. A plan becomes durable only after explicit creation. Resume advances to the next pause or completion. The quiz submission and instructor review routes remain authoritative. A grade correction hides old grade-dependent results until resume. Deleting personal material removes its workflows.

Local verification passed 30 backend tests, 41 Python tests and both offline smoke suites. Disposable MongoDB fixtures exercised concurrent creation, active and expired leases, simulated interruption after quiz insertion, draft and submission reuse, instructor corrections, access revocation and deletion. No live provider, deployment restart or browser test was performed for Phase 5.3.

## Phase 5.4 unified AI interface

Restart Express and refresh the frontend. Ask AI includes study plans and class chat. Library selections can start a plan. Reports link back to the originating plan or start a new attempt-specific review. A saved plan shows the last checkpoint until the learner requests continuation.

The production frontend build, 14 Chrome tests with simulated APIs, 30 backend tests and the offline document integration suite with disposable MongoDB passed. Browser coverage includes clarification, selected PDF pages, written question settings, quiz submission, resuming from a report, waiting for review and retrying. Live Gemini and Atlas were not exercised in this phase.

## Phase 5.5 reliability and measurements

Restart Express and FastAPI. Optional backend setting EDUTRACE_WORKFLOW_TRACE=1 enables request timing logs. See [measurement instructions](ai-service/README.md#phase-55-checks-and-telemetry). Phase 5.5 passed 31 backend, 45 Python and 14 fixture Chrome tests and both offline smoke suites. The initial live Gemini revision failed with 503. The successful rerun of the synthetic planner, quiz and revision check took 13.05 seconds and reported 1,145 tokens. See PHASE.md for separate offline timing and coverage. No new services or keys were added.

## Interface follow-up - Dropdown menus

All frontend select fields now use the shared Radix Select component with themed pop-up menus. The production build and 15 fixture Chrome tests passed, including mobile keyboard navigation, focus restoration, question type changes and the default exam timer. No backend changes were required for the dropdown update.

## Phase 6 voice studio

Restart Express, FastAPI and Next.js after updating. The backend package includes ws. Keep the existing Gemini settings. Deployed proxies need WebSocket upgrades on /api/personal/voice/live and a matching allowed frontend origin. For microphone use, open the site on localhost or HTTPS.

Open Library → material → Voice. Tutor supports editable dictation, hands-free turns, interruption, replay and typing. Viva supports 3, 5 or 10 questions and cited feedback. Return to the same material selection and choose Viva to reopen or delete recent sessions. Tutor conversation history is in memory. Viva text expires in one hour unless 30 days is selected. No audio files are saved. Recognition may use the browser vendor's online service.

Verification passed 33 Node tests, 47 Python tests, 17 Chrome tests, production frontend build and both offline integration suites. Browser speech was simulated. A live Gemini check used synthetic text for a cited tutor answer, grading and a distinct follow-up. Microphone, physical playback and deployed WebSocket proxy behavior have not been verified.

## Past results interface

Implemented expanding search, row skeleton handoff, sliding filter indicator and anchored sorting by date or score. Production build and 18 Chrome fixture tests passed, including layout checks at 320, 390 and 744 pixels.

## Phase 7 adaptive learning

Restart Express, FastAPI and the frontend. Open Dashboard → My learning or /learning as a student. No new provider or credentials are needed. Existing completed quizzes and unexpired vivas populate the profile. Plan prioritizes weak topics with source-based practice. Cards schedules recall. Weekly compares the last seven calendar days with the previous seven in the browser time zone. See D028 for the scoring policy.

The production build, 38 backend, 48 Python and 19 Chrome tests and both offline smoke suites passed. Disposable MongoDB checks covered different users, a 50% to 70% mastery update, duplicate ratings, regrading, revoked access and viva removal. A live Gemini check retried a 503 and produced a new cited question on synthetic material. No live Atlas workflow was used for Phase 7.

## Phase 8A assistant access

Students can open **Profile > Assistant connections**, name an assistant and select permissions. Start with progress alone to ask about weak topics. Copy the displayed server URL and one-time key into a trusted client's Streamable HTTP settings. Use the key as a bearer token in the Authorization header. Use HTTPS outside localhost. The client must support manually configured headers and be able to reach the backend. A hosted client cannot reach a student's localhost directly.

| Permission | Tools |
| --- | --- |
| Materials | `list_sources`, `search_material`, `get_summary` |
| Progress | `get_results`, `get_progress`, `weak_topics`, `generate_flashcards` |
| Create | `generate_assessment`, `create_study_plan` |

Search matches literal text within one source. Results include up to 25 recent attempts. Daily totals use UTC. Review cards come from due feedback. Creation requires a personal source ID, so pair it with materials access for discovery. Assessment generation spends generation quota. Resume saved plans inside EduTrace.

Run `npm.cmd --prefix backend test` for in-memory SDK coverage. Run `.venv/Scripts/python.exe smoke.py --documents` from ai-service for local HTTP checks including key revocation, classroom removal, private sources, plan retries and simulated quiz generation. This passed locally. No live provider, Atlas or hosted assistant was tested for MCP.

## Phase 8B Google Workspace

Use the Google web OAuth client configured in `backend/.env.local`. See `backend/.env.local.example` for the four Google settings. Keep the 32-byte hex token key private and stable across restarts and backend replicas. Losing the key requires disconnecting and reconnecting accounts. Restart Express after changing settings.

1. Open the frontend at `http://localhost:3000` and sign in as a student. The frontend origin must match EDUTRACE_FRONTEND_URL so the OAuth verifier stays in the same tab and origin. Register `http://127.0.0.1:5050/api/integrations/google/callback` as the exact local Google redirect URI.
2. Open the student profile and choose **Assistant connections** in the header beside **Sign out**. Under Google Workspace, choose Drive, Calendar or both. Connect with an OAuth test account. Check which permissions were granted after returning.
3. Browse PDFs and confirm one import. Check that the private document opens. Preview a future session and cancel first, then approve a separate preview and check the primary calendar.
4. Disconnect to remove local access and request Google revocation. Existing imports and events remain. Reconnect to change permissions.

The document smoke suite replaces Google endpoints with fixtures and exercises the HTTP routes, refresh, PDF ingestion, scope and owner isolation, concurrent confirmation and disconnect. The production build and 41 backend tests passed. Live consent, provider permissions and writes remain unverified. No Google tool is exposed to inbound assistant keys.

Google Cloud showed zero testers when diagnosing the 403. The matching project now lists the approved test account. Start a new connection and choose that account. Google consent and live operations remain unverified.

Library PDF uploads include local page navigation before submission. Recent material and the library display first-page previews for visible PDF rows using the authenticated private file endpoint.

Connections now shows Drive and Calendar side by side on wider screens. Search by the beginning of the PDF name across Drive, optionally select Owned by me, and use Previous or Next within filtered results. The newest uploads appear first. A file above 8 MB stays visible with its limit indicated. A simulated search cannot confirm availability of a specific user's PDF.

## Dashboard and material presentation

The student dashboard reads seven local calendar days from the existing learning report. Columns count questions and reviews. The ring shows the average for graded questions, with an empty state for no scores. Desktop navigation becomes a sidebar above 980px. Mobile uses the menu.

Dashboard and library share first-page previews and YouTube thumbnails. The PDF badge is removed. If a title is unavailable, the server prefers saved topics then recurring transcript terms. Opening a personal lecture can repair the title using the embedded player's metadata. Previously created quiz names are unchanged. The production build, 42 backend tests, 22 Chrome tests with simulated accounts and disposable document smoke suite passed. Live player metadata remains unverified.
