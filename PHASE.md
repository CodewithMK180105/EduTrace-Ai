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
| 5 | AI agents | v2.3 | Implemented through 5.5 |
| 6 | Voice tutor and viva | v2.3 | Browser speech implemented |
| 7 | Personalized learning | v2.4 | Implemented |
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

### Phase 5.1 — Shared LangGraph architecture and supervisor

**Implemented.** Restart FastAPI or rebuild its image to load the supervisor.

- [x] Share typed request, route, streaming mode and result state across a bounded graph.
- [x] Route existing authorized requests to tutoring, summaries, MCQs, written questions and grading. Preserve streaming, evidence and endpoint response formats.
- [x] Add a service-only planning endpoint for ordered study intents, question count and difficulty. Reject route overrides. A plan cannot invoke tools.
- [x] Test access, routing, malformed plans, timeouts, streaming and existing workflows.

Live Gemini generated the expected assessment, evaluation and revision plan for five hard SQL questions. This verified planning only. The Python suite and offline HTTP smoke checks use fixtures.

### Phase 5.2 — Specialized AI agents

**Implemented.** Restart Express and FastAPI or rebuild the service images.

- [x] Route tutoring, summaries, assessment generation and evaluation through specialist nodes using the existing generation and grading services.
- [x] Add revision cards with practice prompts and a coach that recommends one next activity. Link advice to saved questions and page or video citations.
- [x] Resolve explicit actions against authorized personal selections or quiz attempts in Express. Recheck publication, enrollment and ownership. Keep private grading inputs out of advice and student responses.
- [x] Verify invalid references, duplicate submission, instructor corrections and revoked enrollment with fixtures.

Individual specialist endpoints run one action. The Phase 5.3 workflow API can sequence approved actions. Both offline smoke suites passed. Live Gemini generated one revision card and a practice recommendation from a synthetic queue question.

### Phase 5.3 — Persistent memory and resumable workflows

**Implemented in Express and MongoDB.** Restart the backend. No new provider or credentials are needed.

- [x] Persist each owner's approved steps, selection, results, position, quiz and attempt references.
- [x] Pause for student submission and for unresolved instructor reviews of uncertain classroom answers.
- [x] Resume on explicit request after authorization. Reuse the quiz, normal submission and reward ledger.
- [x] Recover expired worker leases and invalidate advice after grade corrections.

Verified with disposable MongoDB and simulated model outputs, including a simulated interrupted quiz insert. No live Atlas or Gemini requests were used for this phase. The Phase 5.4 interface uses these endpoints.

### Phase 5.4 — Unified AI interface

**Implemented.** Open Ask AI → Study plans, or choose Plan in a Library material after selecting a passage, pages or a time interval. Class chat remains available.

- [x] Accept a study goal, request clarification and preview ordered steps before approval.
- [x] Let students choose question type, count and difficulty. Save the approved goal and material title.
- [x] Show progress, pauses and cited feedback in a saved thread. Preserve the plan link through the existing assessment and results screens.
- [x] Resume from saved plans and start a review for a specific completed result. Show instructor review status, retry controls and source excerpts.

Verification passed with 14 fixture Chrome tests, 30 backend tests, the production build and the offline document integration suite. Live provider verification remains separate.

### Phase 5.5 — Testing, performance and recovery

**Implemented.** Phase 5 is complete. Phase 6 voice and Phase 7 adaptive learning can now proceed independently.

- [x] Test multi-step requests, interruption, permission changes, concurrent sessions and duplicate resumes.
- [x] Measure generation latency and token use, add privacy-safe tracing and verify workflow limits and recovery.
- [x] Reduce saved-plan data reads, renew active leases and bound transient retries for planning and revision guidance.

The offline five-question fixture restored a draft, submitted it, identified the missed question and resumed just the interrupted coaching step. The trace-enabled run took 199.7 ms. Completed-plan reads over 20 requests had p50 9.5 ms and p95 13.5 ms on local MongoDB.

The first live synthetic Gemini check stopped on a revision 503. After retry handling was added, a fresh run passed planning, five hard SQL questions and a revision card in 13.05 seconds with 535 input and 610 output tokens reported for that successful run. Transient retries were verified with fixtures. No production load test or live Atlas workflow was run.

**Done when** a student can request five difficult questions, submit answers later, and receive targeted explanations in the same workflow.

## Phase 6 — Voice AI and viva examinations

**Implemented for Personal Learning using the approved browser speech APIs.** Open Library → a PDF or video → Voice. Select the scope first.

- [x] **6.1 — Voice controls.** Request the microphone on user action. Show interim words, editable dictation, stop controls, language choice and typed fallback.
- [x] **6.2 — Tutor.** Ground responses in the active selection. Show evidence and support spoken replies, replay and page or timestamp navigation.
- [x] **6.3 — Viva.** Run 3, 5 or 10 oral questions, grade each answer, adapt follow-ups and difficulty, and display a cited report.
- [x] **6.4 — Hands-free conversation.** Browser speech detection ends each turn. Authenticated WebSockets stream tutor text. Browser synthesis reads validated replies. Allow interruption, HTTP fallback and retry after disconnect. Resume vivas from saved turns.
- [x] **6.5 — Privacy and testing.** EduTrace stores no raw audio. Temporary viva text expires after one hour by default, with optional 30-day retention and manual deletion.

The browser-speech choice changes the original audio streaming design. The connection carries text and supports alternating turns with a manual interrupt. There is no server audio stream or simultaneous full-duplex speech. Browser recognition may use a vendor service. Language and voice availability depend on the device.

Live Gemini verified a cited answer, grading and a distinct follow-up using synthetic queue text. Simulated speech and disposable MongoDB checks are separate from hardware verification. Physical microphone and speaker behavior remains unverified.

**Done when** a student can discuss selected material by voice, complete a viva, and review feedback linked to the source.

## Phase 7 — Personalized and adaptive learning

**Implemented.** Open Dashboard → My learning. The page is also linked from Past results and Ask AI.

- [x] **7.1 — Profiles.** Compute topic mastery from authorized completed assessments and unexpired vivas. Recompute after corrections and enrollment changes.
- [x] **7.2 — Adaptive recommendations.** Prioritize low scores, show recent evidence and select easy, medium or hard practice.
- [x] **7.3 — Spaced repetition.** Derive question and answer cards from past work, retain citations and schedule recall reviews independently per student.
- [x] **7.4 — Goals and reports.** Order today’s plan, persist a daily target and compare a rolling seven-day activity report with the preceding week in the learner’s time zone.
- [x] **7.5 — Reassessment.** Generate practice from the topic’s weakest cited question, score it server-side and recompute mastery without changing formal grades or coins.

Verification passed with distinct fixture histories, scoped card reviews and a reassessment that raised mastery from 50% to 70% and moved practice from easy to medium. The production build, both offline smoke suites and 105 automated tests passed. Live Gemini produced a cited practice question on synthetic text after a transient 503 retry. Live Atlas was not exercised.

**Done when** students with different performance histories receive distinct, evidence-based recommendations that update after reassessment.

## Phase 8 — MCP integration

### 8A — EduTrace MCP server

- [x] Start with read-only tools for listing sources, searching material, retrieving summaries, and viewing results, progress, and weak topics.
- [x] Reuse Express permission checks and test isolation across users and classrooms.
- [x] Add tools for generating assessments, study plans, and flashcards.

Student setup is under **Profile > Assistant connections**. The local SDK smoke test exercises all nine tools over HTTP with disposable MongoDB and simulated generation. No hosted assistant was used.

### 8B — External MCP clients

- [x] 8B.1 — Connect Google Drive using student OAuth and a self-hosted MCP adapter. Search by filename prefix, filter by ownership and import selected PDFs up to 8 MB.
- [x] 8B.2 — Preview and confirm a revision session on the student's primary Google Calendar.
- [x] Separate Drive and Calendar scopes, protect stored refresh tokens, support disconnect and require one-use approval for writes.
- [x] Verify the approved account appears in the matching Google Cloud test audience.
- [ ] Verify a live Google consent flow, Drive import, Calendar event and disconnect with a test user.
- [ ] Future integrations subject to approval include Notion export, GitHub study and research sources.

The local HTTP fixture passed with simulated Google responses, disposable MongoDB and the in-process MCP client and server. No live Google account was connected during testing.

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

## Interface follow-up - Dropdown menus

All frontend select fields now use the shared Radix Select component with themed pop-up menus. The production build and 15 fixture Chrome tests passed, including mobile keyboard navigation, focus restoration, question type changes and the default exam timer. No backend changes were required for the dropdown update.

## Past results interface

Implemented expanding search, row skeleton handoff, sliding filter indicator and anchored sorting by date or score. Production build and 18 Chrome fixture tests passed, including layout checks at 320, 390 and 744 pixels.

### Workspace UI follow-up

- [x] Desktop sidebar and mobile navigation, compact study controls and gliding activity selection.
- [x] Weekly activity and score charts, document and lecture frames, loading states and contextual lecture labels.
- [ ] Verify live YouTube player title capture on a lecture missing its original metadata.
