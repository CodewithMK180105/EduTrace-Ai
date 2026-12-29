# EduTrace AI 2.0 development roadmap

See [project context](PROJECT_CONTEXT.md) for current status and [decisions](DECISIONS.md) for the reasons behind the architecture.

The first release replaces n8n while preserving the existing YouTube learning workflow. The core MVP runs through Phase 4 and adds PDF learning, source selection, and mixed assessments. Later releases add agents, voice, personalization, MCP, and classroom features.

Keep Next.js, Express, and MongoDB. Express remains responsible for authentication, permissions, application data, and rewards. A Python FastAPI service runs AI workflows using LangChain and LangGraph.

## Releases and estimates

| Phase | Deliverable | Release | Working days |
| --- | --- | --- | ---: |
| 0 | Foundation and refactoring | v2.0 | 3–5 |
| 1 | Replace n8n | v2.0 | 5–8 |
| 2 | Retrieval and knowledge base | v2.1 | 5–7 |
| 3 | PDFs and selective learning | v2.1 | 6–9 |
| 3.5 | Infrastructure and performance optimization | v2.1 | Complete |
| 4 | Advanced assessments | v2.2 MVP | Implemented |
| 5 | AI agents | v2.3 | 6–9 |
| 6 | Voice tutor and viva | v2.3 | 6–9 |
| 7 | Personalized learning | v2.4 | 7–10 |
| 8 | Model Context Protocol (MCP) | v2.5 | 5–8 |
| 9 | Classrooms and production readiness | v3.0 | 8–12 |
| | **Total** | | **58–87** |

Estimates assume one full-time developer familiar with the stack. Allow extra time for learning, AI quality evaluation, and integration issues. Follow the phases in order through Phase 5. Phases 6 and 7 can then proceed independently before Phase 8.

## Phase 0 — Foundation and refactoring

**Status — In progress.** Local access tests pass. The AI service and authenticated client are in place. Database integration and security cleanup are still pending.

Prepare the application for migration while keeping current user workflows available.

- [ ] Document existing API contracts and add regression tests for authentication, learning, assessments, and rewards.
- [x] Enforce classroom membership and instructor ownership on classroom routes.
- [x] Check quiz publication, enrollment or personal ownership, and attempt ownership on quiz routes. Hide answer keys before completion.
- [x] Add local classroom and quiz access regression tests. Run `npm test` in `backend/`.
- [x] Verify Atlas authentication, account creation, private PDF storage and cleanup with temporary records.
- [x] Review personal video and chat session ownership and verify access controls against a test database.
- [x] Retire the legacy environment file, generate new local MongoDB and JWT credentials, and provide ignored configuration templates.
- [ ] Revoke exposed credentials at the old providers and confirm external deployments no longer use them.
- [ ] Centralize configuration, request validation, error handling, and rate limits.
- [x] Create `ai-service/` with FastAPI, Pydantic, and pytest. Add Docker Compose for local development.
- [x] Add an authenticated Express client for the AI service and test service failures.

**Done when** existing workflows pass regression tests, Express reaches the AI service, and unauthorized requests are rejected.

## Phase 1 — Replace n8n with LangChain and LangGraph

**Status — Live Gemini smoke test passed.** Real YouTube extraction and isolated database checks are pending. See the [AI service guide](ai-service/README.md).

- [x] Configure a model provider, reusable prompts, structured outputs, timeouts, retry limits, and token tracking.
- [x] Retain existing YouTube transcript extraction and replace the n8n transcript processing step.
- [x] Migrate summaries, then chat with conversation history, then MCQ generation.
- [x] Build a LangGraph workflow that cleans content, generates questions, validates answers and evidence, and retries invalid output within a fixed limit.
- [x] Compare each replacement against representative inputs and existing API contracts.
- [x] Remove n8n services, webhook configuration, and obsolete dependencies after offline compatibility checks.
- [x] Run the live Gemini smoke test with a synthetic lecture and in-memory persistence.
- [ ] Verify the full workflow with a real YouTube transcript and isolated MongoDB.

| Internal endpoint | Purpose |
| --- | --- |
| `GET /ai/health` | Check service health |
| `POST /ai/transcript/process` | Normalize transcript segments |
| `POST /ai/summary/generate` | Generate a summary |
| `POST /ai/chat` | Answer a learner's question |
| `POST /ai/quiz/generate` | Generate validated questions |

**Done when** a student can submit a YouTube video, read a summary, ask questions, and complete an MCQ assessment with n8n disabled.

## Phase 2 — Retrieval and knowledge base

**Status — Implemented for YouTube.** Verified with live Gemini on synthetic lectures, embedded Qdrant and a disposable MongoDB. Existing videos register on first chat. The optional bulk backfill has not been run against application data. PDF page metadata follows in Phase 3.

Ground AI responses in material the learner is authorized to access.

- [x] Introduce `LearningSource` and migrate existing video references while preserving quizzes, attempts, and history.
- [x] Split content into searchable chunks with source IDs, video timestamps, and access metadata.
- [x] Configure embeddings and Qdrant for retrieval-augmented generation (RAG).
- [x] Filter by authorized source and scope before retrieval. Recheck permissions on each request.
- [x] Add conversation history, clickable citations, and a response for insufficient evidence.
- [x] Test retrieval accuracy, citation alignment, and isolation between users and classrooms.

**Done when** a learner can ask about a long lecture, follow citations to relevant timestamps, and receive a clear explanation when the lecture lacks the answer.

## Phase 3 — PDF support and selective learning

**Status: implemented for personal learning.** A live Gemini run used a synthetic PDF. Video interval checks used fixture captions. The new SerpApi key returned 402 captions on a public sample. Start-only captions now use the next caption boundary.

Give students control over which parts of a source they study.

### 3A — PDF processing

- [x] Validate uploads, store PDFs privately, and display processing status.
- [x] Extract text page by page, index it, and add an in-browser PDF viewer with chat and summary controls.
- [x] Support text-based PDFs first. Identify scanned documents that require OCR and explain the limitation.
- [x] Delete associated files, chunks, and vectors when a source is removed.

### 3B — YouTube selection

- [x] Add a timeline range slider, manual start and end times, and transcript selection.
- [x] Validate boundaries and restrict summaries, tutoring, and quizzes to the selected interval.

### 3C — PDF selection

- [x] Support whole documents, page ranges, individual pages, detected chapters, and highlighted passages.
- [x] Apply selection limits before model calls and verify citations against the selection.

**Done when** a student can study a chosen video interval or PDF selection and tests confirm that generated content excludes material outside it.

## Phase 3.5 - Infrastructure and performance optimization

**Complete. Live ImageKit verification passed.** New uploads default to private ImageKit storage. Local disk is an explicit development option. Existing MongoDB files remain readable.

- [x] Store new private PDF files outside MongoDB and retain existing document access.
- [x] Cache scoped summaries and index references with Redis and an offline fallback.
- [x] Index sources after ingestion and on transcript changes using background jobs.
- [x] Send revision references for chat and recover from missing Qdrant indexes.
- [x] Stream draft answers and persist only validated results.
- [x] Index MongoDB lookups and batch quiz history reads.
- [x] Benchmark representative retrieval and caching paths and document test boundaries.

- [x] Verify private upload, signed read and deletion with fresh ImageKit settings.

### Measurements and verification

Run `ai-service/.venv/Scripts/python.exe ai-service/benchmark.py` from the root. With 900 synthetic captions and 60 chunks, indexing took 29.2 ms. After warmup, 30 runs per path gave the following results.

| Request | Bytes | Median | p95 |
| --- | ---: | ---: | ---: |
| Full transcript | 104,038 | 10.13 ms | 13.34 ms |
| Revision reference | 237 | 4.07 ms | 7.49 ms |

These timings cover parsing and retrieval with deterministic embeddings and in-memory Qdrant. They exclude network, MongoDB and Gemini latency. Cache tests cover reuse, concurrent calls, refresh, recovery and scope isolation. The document smoke test passed with both local Redis in WSL and the offline fallback. Docker Compose configuration validated. The container was not run.

## Phase 4 — Advanced assessment engine

**Implemented.** Personal Learning supports selected PDF pages, highlighted text and YouTube intervals. Classroom instructors can publish assessments for their lectures.

- [x] Configure question counts, marks, difficulty, duration, language, practice or exam mode, and Bloom's taxonomy level.
- [x] Generate short, long, and scenario-based questions with private reference answers, rubrics, and source evidence.
- [x] Grade MCQs deterministically. Evaluate written responses criterion by criterion with partial marks and feedback.
- [x] Compare AI marks with instructor decisions and report the mean absolute difference. Fixture comparisons passed. Route uncertain grades for review and allow instructor overrides.
- [x] Produce downloadable PDF reports with section scores, topic accuracy, explanations, citations, and revision suggestions.
- [x] Test submissions, retries, and reward accounting so each completed attempt earns rewards only once.

**Done when** students can complete mixed assessments on selected PDF pages or video timestamps and review a report showing how each mark was awarded.

**Verification.** A live Gemini check generated MCQs and all three written formats and graded synthetic answers. A separate live mixed assessment used a selected page of a generated PDF, temporary MongoDB and local file storage. It verified private rubrics, grading, retry accounting and a downloaded PDF. The offline classroom check tested a selected video interval, exam expiry, simultaneous submissions and an instructor override.

**Remaining validation.** Collect independent instructor-scored examples before making claims about grading accuracy. The classroom test used a scripted decision. The broader live document regression run encountered provider errors during summary or chat. These paths passed offline. Submission and results now have Chrome coverage with simulated API data.

### Stabilization after Phase 4

- [x] Keep transcript scrolling inside its panel and show video alongside it from 640 CSS pixels.
- [x] Clear invalid startup sessions and distinguish backend lookup failures from authentication failures.
- [x] Retry transient generation failures once, preserve failed chat questions and test selection-scoped search recovery.
- [ ] Rerun the full live PDF workflow when Gemini availability improves. The latest run passed summary and chat and failed at written question generation with HTTP 503.

### Interface redesign

- [x] Introduce shared typography, theme switching, Radix dialogs, notifications, Lucide icons and loading states across the frontend.
- [x] Add an illustrated homepage with an interactive study example, instructor information, FAQ, page turns, motion path and reduced-motion styles.
- [x] Use classroom records and completed attempts for class analytics. Test instructor authorization and corrected scores.
- [x] Validate password confirmation before registration and display connection errors inline.
- [x] Verify production build and ten Playwright cases in Chrome. Viewports include 390, 744 and 1440 pixels. Signed-in checks use fixture responses. The offline MongoDB smoke test verifies the underlying analytics endpoint separately.

### Assessment history and report routing

- [x] Add searchable Results navigation for completed personal and classroom attempts, with provisional marks and report downloads.
- [x] Redirect earlier nested report URLs to the dedicated report page while retaining the attempt ID.
- [x] Use separate React keys for the extracted page text and PDF preview. Verified page changes in development Chrome with simulated responses.
- [x] Verify result ownership, updated grades, removal of access after unenrollment and deletion of associated history in disposable MongoDB.

## Phase 5 — Multi-agent AI system

Coordinate existing services through a shared LangGraph workflow.

| Agent | Responsibility |
| --- | --- |
| Supervisor | Route requests and coordinate steps |
| Tutor | Explain concepts using source evidence |
| Assessment generator | Create tailored questions |
| Evaluator | Apply rubrics to written answers |
| Revision assistant | Prepare targeted review material |
| Learning coach | Recommend the next learning activity |

- [ ] Define shared state, intent routing, conditional transitions, and permission-checked tools.
- [ ] Persist checkpoints so workflows can pause for student submissions or instructor approval and resume afterward.
- [ ] Add execution limits, tracing, error recovery, and tests for multi-step requests.

**Done when** a student can request five difficult questions, submit answers later, and receive targeted explanations in the same workflow.

## Phase 6 — Voice AI and viva examinations

- [ ] **6A — Push-to-talk tutor.** Add microphone permission, recording controls, speech recognition, tutor integration, speech synthesis, playback, and language selection.
- [ ] **6B — Viva examiner.** Ask oral questions, evaluate responses, adapt follow-ups and difficulty, and generate a final report.
- [ ] **6C — Real-time conversation.** Add WebSockets, streaming audio, voice activity detection, interruptions, and session recovery.
- [ ] Keep raw audio storage off by default and provide explicit retention controls and a text fallback.

**Done when** a student can discuss selected material by voice, complete a viva, and review feedback linked to the source.

## Phase 7 — Personalized and adaptive learning

- [ ] Build learning profiles and track topic mastery from assessment history.
- [ ] Identify weak concepts, adapt question difficulty, and recommend targeted revision.
- [ ] Generate flashcards and schedule spaced repetition.
- [ ] Create study plans, daily goals, and weekly performance reports.
- [ ] Reassess weak topics and update recommendations as performance changes.

**Done when** students with different performance histories receive distinct, evidence-based recommendations that update after reassessment.

## Phase 8 — MCP integration

### 8A — EduTrace MCP server

- [ ] Start with read-only tools for listing sources, searching material, retrieving summaries, and viewing results, progress, and weak topics.
- [ ] Reuse Express permission checks and test isolation across users and classrooms.
- [ ] Add tools for generating assessments, study plans, and flashcards.

### 8B — External MCP clients

- [ ] Connect approved services for importing Google Drive materials, exporting Notion notes, scheduling calendar events, and studying GitHub repositories or research sources.
- [ ] Scope permissions per integration, support revocation, and require confirmation before external changes.

**Done when** an authorized assistant can retrieve a student's progress and EduTrace can use an approved external integration while respecting permissions and confirmation requirements.

## Phase 9 — Classroom expansion and production readiness

### Classroom workflows

- [ ] Replace mock student classroom and instructor analytics data with live API responses.
- [ ] Complete instructor video management and support classroom PDFs.
- [ ] Add assignment creation, publication, deadlines, grading review, and overrides.
- [ ] Give instructors class-wide topic analysis, student progress comparisons, and an AI assistant for remedial material.

### Production readiness

- [ ] Add quotas and model cost monitoring. Load-test the Phase 3.5 queue and cache.
- [ ] Centralize logging and AI workflow observability with privacy and retention controls.
- [ ] Automate integration and end-to-end tests in CI/CD.
- [ ] Test deployment, rollback, database backups, and recovery.

**Done when** an instructor can publish material, assign work, review grades, and inspect real class analytics, and the team has verified deployment and recovery procedures.

## Phase 4 follow-up - Study notes and reader

Implemented topic explanations, cited key points, definitions and takeaways for PDFs and lectures. Added fit-to-width reading, zoom, page navigation and a separate text view.

Local checks passed with 27 backend, 17 Python and 11 Chrome tests, production build and fixture smoke checks including documents. Browser tests used simulated accounts and a generated two-page PDF. Live Gemini checks on synthetic SQL pages and captions returned four and five cited topics respectively. The original 59-page document was not tested.
