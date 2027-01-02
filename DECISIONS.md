# EduTrace AI decisions

Record changes to architecture, permissions, and delivery strategy here. Mark a decision as implemented only when the code supports it. When a decision changes, preserve its rationale and link to the replacement.

See [project context](PROJECT_CONTEXT.md) for the current implementation and [the roadmap](PHASE.md) for task status.

## D001 — Keep the existing application and migrate incrementally

**Adopted.** Keep Next.js, Express, and MongoDB. Express remains responsible for authentication, authorization, application data, and rewards. Existing accounts, learning history, quizzes, and attempts must survive the migration.

Migrate one AI workflow at a time so its behavior can be compared with the current API. The old webhook modules were retired after offline integration checks. Live Gemini verification passed using synthetic content and in-memory persistence.

## D002 — Enforce access before classroom and quiz handlers run

**Implemented for classroom and quiz routes.** [Access middleware](backend/middleware/access.js) checks class membership or instructor ownership. Published personal quizzes require ownership. Published classroom quizzes require enrollment. Submission requires the student's own in-progress attempt for the requested quiz. Results and reports require a completed attempt for that student and quiz.

These checks keep grading and report generation behind the same access rules. Missing or inaccessible resources return 404. Student quiz payloads omit answer keys before completion. Personal video and chat authorization remain separate follow-up work.

## D003 — Use a private Python service for AI workflows

**Implemented in Phase 1.** Express calls FastAPI over an authenticated internal API. Pydantic validates payloads, LangChain connects to Gemini, and LangGraph coordinates generation and validation. This isolates AI dependencies while adding a service that needs health checks, timeouts, and failure tests.

## D004 — Preserve evidence and scope across learning materials

**Planned for Phases 2–4.** Represent videos and PDFs as learning sources with timestamped or page-aware chunks. Apply permissions and selected ranges before retrieval. Preserve references so students can verify explanations and assessment feedback. Keep MCQ scoring deterministic and use reviewable rubrics for subjective grading.

## D005 — Keep transcript evidence and grading under application control

**Implemented in Phase 1.** Express retrieves authorized content and supplies the last 12 chat messages for the current session. The prompt labels each segment with its index. Summaries require a source index because the live provider returned invalid evidence with the shared nullable schema. Chat can omit the index when the transcript does not answer the question. The Python service looks up the cited text and timestamps in the transcript, validates output structure, and retries invalid generations once. This prevents invented timestamps but cannot prove that a cited segment supports a claim. Express keeps answer keys and grades MCQs.

The personal generation response returns quiz metadata only. The advanced transcript response drops the unused webhook payload. Classroom quizzes remain unpublished until instructor approval. Subjective generation and grading are reserved for Phase 4.

## D006 — Register existing videos without rewriting their references

**Implemented in Phase 2 for YouTube.** Each LearningSource reuses the corresponding Video ID. The existing Video owns transcript content and remains the authorization reference. New uploads register immediately. Older videos register on first chat or by an idempotent metadata backfill. No quiz, attempt or chat ID needs to change.

## D007 — Retrieve evidence per lecture and access scope

**Implemented in Phase 2.** Express resolves the authenticated user's access before every question and history read. It supplies a source ID and a personal-owner or classroom scope. Qdrant filters both fields plus a hash of the normalized transcript and embedding model. Classroom members share vectors and keep separate chat sessions. Updated transcripts are reindexed on the next question.

The first question incurs indexing time and embedding cost. Subsequent questions reuse vectors and embed only the query. Express still sends the transcript to FastAPI to check the revision. Gemini chat receives at most five matching chunks plus recent history. Whole-lecture summaries and quizzes retain their Phase 1 coverage. A missing match or uncited answer produces an explicit insufficient-evidence message. Embedded Qdrant supports local single-process development. Compose uses a dedicated Qdrant container.

## D008 - External API approval throughout development

User directive. Ask before using any additional provider or credentials. Keep the Gemini API configured during Phase 1. SerpApi is explicitly approved for YouTube transcripts only with a newly supplied EDUTRACE_SERPAPI_KEY. Never fall back to SERPAPI_KEY, n8n, ImageKit or the old oEmbed title request. Use one transcript request and derive a title locally when absent. User credentials belong in ignored local files or private deployment configuration.

## D009 - Private PDFs and selection boundaries

Store the original PDF and extracted pages together on the existing MongoDB content record. The legacy Video collection and videoId field are retained for quizzes, sessions and history. LearningSource distinguishes PDF and YouTube material. The file is excluded from normal queries and served only by an authenticated owner endpoint. Local pypdf extraction reads outlines and chapter headings. Image-only PDFs need OCR and are rejected with guidance.

Validate requested pages, highlighted text and caption boundaries in Express before passing content to the AI service. Only complete captions qualify. Selected answers use isolated chat sessions and vector revisions. Source deletion removes all selection indexes. The first question for a new selection triggers embedding. This avoids sending unselected pages to the model and can incur new embedding costs for overlapping selections.

## D010 - Isolate local development storage and credentials

Use a fresh, authenticated MongoDB instance on 127.0.0.1:27018 for application data and keep Qdrant for local vector retrieval. This avoids a hosted search request during development. No performance comparison with Pinecone has been benchmarked. Reassess with representative query latency, concurrency and cost measurements before changing providers.

Express reads the EDUTRACE-prefixed settings in backend/.env.local and listens on port 5050. The backend, seed script and source backfill ignore the old MongoDB URI. A fresh JWT secret invalidates previous tokens. No previous database content was migrated. Removing the old file from the index does not revoke credentials stored in Git history.

## D011 - Allow Atlas for application data

The user supplied a new Atlas cluster. Use its host and database username with the privately configured password. Atlas read and write access was verified with temporary records. Atlas uses edutrace_v2 with admin authentication. A configured Atlas connection does not silently retry against the local database on error. Qdrant remains independent.

## D012 - Phase 3.5 infrastructure

Use local Redis through Compose with BullMQ jobs, a bounded in-process cache and an offline queue. Jobs carry a source ID and a revision token. Workers load content through the existing MongoDB connection. This keeps the Express application responsible for source ownership and avoids introducing another database client in Python.

The user approved a fresh ImageKit integration for private PDFs. This supersedes D008 for new ImageKit credentials only. Keep original PDF bytes out of MongoDB for new uploads. Retain authenticated reads for older PDFs. The server proxies short-lived signed downloads after owner checks. Never fall back to pre-migration credentials.

Live verification passed using the new account and a synthetic PDF. The storage adapter confirmed private upload, identical bytes on signed download and successful deletion. Existing MongoDB files remain in place.

### Retrieval and failure handling

Express checks access on each request. Whole-source chat uses a revision and chunk count after indexing. A missing or stale index triggers one rebuild and retry. Selected content keeps its own revision. Only validated final answers enter history. A refresh bypasses summary cache reads.

The in-process cache holds up to 256 entries for one hour. Offline jobs and cache entries are lost on restart. Chat can index on demand. Local disk storage requires explicit configuration to avoid silently changing where private files are stored.

## D013 - Assessment generation and grading

Use the approved Gemini configuration. Generate MCQs and written questions separately from the same authorized selection. Validate evidence indices, types, counts, distinct criteria and total marks. The learner never receives the private reference answer. Express scores MCQs and blanks locally. Gemini assesses nonblank written answers against each private rubric in half-mark increments. Reject missing, reordered or out-of-range grades. The server calculates the final percentage from total awarded marks divided by total possible marks.

The first release offers English, Spanish, French, German and Portuguese. Assessment text and generated feedback follow the selected language. Source excerpts remain verbatim. The interface and report headings remain English.

## D014 - Attempts, rewards and review

Use one resumable attempt per quiz and learner. A unique sparse key leaves existing attempts intact. A server deadline governs timed work. Late submissions grade the previously saved draft. Submitting after the browser closes requires reopening the attempt. Publication freezes the time limit.

Only one atomic in-progress to completed transition wins. A versioned user ledger applies the score and reward together. Opening results or restarting a completed quiz reconciles a missed update. Keep +3 per correct MCQ and -1 per missed MCQ with a zero balance floor. Add up to 3 coins per written response in proportion to its score, rounding the combined written bonus down. Instructor corrections update the average without a second reward or a retroactive coin change.

Show uncertain classroom grades as provisional and prioritize them for the classroom owner. Save the instructor mark, reason, identity and time separately from the original rubric breakdown. Compare the latest instructor mark with the AI mark using the mean absolute difference as a percentage of each question's maximum. This measures disagreement among reviewed responses only. Personal work has no assigned instructor.

## D015 - Playback and chat recovery

Keep the player and transcript in the same row at widths of 640 CSS pixels and above. Only scroll the caption container on an active caption change. Short-circuit expired tokens at startup, with signature verification still enforced on the server. A failed database lookup returns 503 and does not invalidate stored credentials.

On an explicit index or retrieval failure, Express ranks passages from the authorized selection using question terms and recent context. It sends at most 30,000 characters to the same authenticated Gemini workflow. This lexical fallback may miss synonyms. It never expands the selection or switches providers. Generation retries once on a transient HTTP status per draft. Log exception type and status without provider bodies or credentials. Keep failed questions editable and save only validated answers.

## D016 - Interface and classroom reporting

Use locally hosted DM Sans and Fraunces, Lucide icons, CSS variables and a persisted light or dark theme. Buttons and dialogs follow the shadcn composition pattern with Radix Slot, Dialog and class-variance-authority. Sonner handles transient notifications. Keep study content and account lists readable with rows and section dividers. Respect reduced motion.

The public sample lesson is illustrative. Signed-in pages use saved data or empty states. The retired /test route opens the library because its generation endpoint no longer exists. Instructor analytics uses current enrolment and published assessments. Count the most recent completed attempt per student and assessment. Show a dash for an undefined average or completion rate. A class lecture opens the original video while transcript management remains separate.

## D017 - Signup confirmation and network errors

Check password confirmation in the signup form and omit the duplicate value from API requests. Login keeps one password field. Show connection failures inline during authentication and use a deduplicated toast elsewhere. An Axios network failure alone cannot identify CORS as the cause. Keep the existing explicit origin allowlist.

## D018 - Result history and stable report URLs

Use a dedicated /results route for history and a quiz ID plus attempt ID for a specific report. Preserve existing links with a temporary redirect. Use the attempt ID as the list key, so multiple recorded attempts for a quiz remain separate. The PDF viewer and extracted page text have distinct page-specific keys.

Read completed attempts without starting a quiz or applying rewards. Return summary fields only and require the same published quiz, owner or current classroom membership as the detail route. Read the saved score so instructor corrections and provisional status appear on the next fetch. Deleting the source still removes its associated attempts.

## D019 - Cited study notes and local PDF rendering

Keep the overview compatible with existing summaries. Version the generation cache and upgrade saved brief summaries on demand. Validate topic depth against input length and require spread across thirds for longer inputs with at least six segments. Collapse verbatim evidence under each topic. Render protected PDF bytes locally with React PDF and its bundled PDF.js worker. Keep the text view for selection and preview failures.

## D020 - Separate intent planning from execution

Route authenticated operations by exact validated request type. This avoids another model call for existing tools and prevents chat text from switching to grading. Express retains ownership, membership and selection checks. Free-text planning uses the approved Gemini configuration and returns a constrained sequence with optional question settings. Treat every proposed step as untrusted and reauthorize before future execution. Keep this graph request-scoped until Phase 5.3.

## D021 - Explicit specialist actions and grounded guidance

Expose each specialist as an authenticated action. A proposed plan grants no permissions. Reuse the existing assessment and submission handlers to keep scoring, deadlines and reward accounting consistent. Express chooses up to five missed questions by lowest fraction earned, or up to five extension questions for a perfect attempt. Use current instructor feedback when reviewed. Only send question, topic, evidence, score, maximum, feedback, provisional status and language to the guidance model. Validate returned indices and attach question IDs and citations on the server. Recompute guidance on request so enrollment changes and corrections take effect.

## D022 - Durable workflows at the authorization boundary

Keep LangGraph specialist calls request-scoped. Express owns durable checkpoints in MongoDB alongside the quiz, attempt and membership records it must reauthorize. Save approved steps and learner-facing results, excluding private grading inputs and credentials. Resume explicitly to avoid background generation or submitting a draft on behalf of a learner.

Enforce a unique owner and requestId pair. Reserve the quiz ID before generation, use an insert-only upsert and fence checkpoint writes with a renewable three-minute lease token and cursor. A crash can require repeating an unfinished model call. Reuse the existing attempt and versioned reward ledger. Compare gradeVersion on read and resume to suppress superseded evaluations and advice.

## D023 - Approved study plans and attempt-specific reviews

Keep the existing quiz and result screens for timing, draft saving, submission and grades. Carry the workflow ID through those screens so the student can continue the same thread. Reading a saved thread is passive. Only explicit start, continue or retry actions call resume. The browser defaults to five medium multiple-choice questions when the planner supplies no settings. The preview allows changes before creation.

Save the student's goal and server-resolved title for the plan list. Verify a supplied result attempt against its owner, quiz and completed status before pinning it to a workflow. Return cited excerpts for revision and coaching. Personal references open the reader or player and classroom evidence stays in the authorized thread.

## D024 - Bounded execution and local workflow measurements

Correlate Express requests and structured model calls with random per-request IDs. Exclude app record IDs, request paths, credentials and study content from these traces. Keep server request logging opt-in. Report unavailable usage as unknown. Separate provider measurements from offline read timing.

Limit concurrent permission checks to four plans per batch and omit transcripts and private quiz details when only metadata is needed. Renew active leases without moving the cursor. Recheck the lease before inserting an assessment and retain the original insert-only quiz ID. Planning and guidance can retry transient provider statuses once. Guidance shares its two-call limit between schema errors and provider retries. Explicit resume handles exhausted retries using the last successful checkpoint.

## D025 - Shared dropdown menus

Use Radix Select for study material, question type, difficulty, Bloom’s level, language, mode, lecture and chapter choices. Render menus in a portal to avoid clipping in reader panels. Reuse the theme colors and Lucide icons. Keep visible labels, keyboard navigation, typeahead and a checkmark for selection. Keep existing option values for API submissions.

## D026 - Browser speech and private practice vivas

Use the user-selected browser speech recognition and synthesis APIs with the existing Gemini text service. Do not send microphone bytes to EduTrace. Disclose that browser recognition may process speech online before the user starts. Offer typing and manual playback. Stop recognition on tab hide and component unmount. Hands-free uses browser endpoint detection and restarts listening after playback. A user can explicitly interrupt.

Authenticate each WebSocket turn with the existing bearer token inside the first message, restrict browser origins and recheck the user and personal selection. Stream text previews and speak the final validated response. Keep tutor history in the current interface. Resume interrupted connections with a fresh turn and retain the typed question for retry.

Treat vivas as practice with separate reports, outside quiz coin awards. Bind saved text to the owner, material and exact selection. Store an active private rubric only until grading. Use optimistic concurrency to reject repeated answers. Persist feedback before requesting the next question. Raise difficulty at 4/5 or better and lower it below 3/5 unless the estimate is uncertain. Enforce expiry on reads and MongoDB TTL cleanup, with immediate manual removal.

## D027 - Past results interactions

Keep the source filter labels on one line and move one indicator between three equal columns. Expand search on focus and retain the expanded field when it contains text. Use the shared Radix menu for date and score sorting with the actual popover origin. Preserve the results heading and toolbar during loading. Respect reduced motion.

## D028 - Personalized learning and practice

Derive the profile from currently visible completed quiz attempts, completed vivas within their retention period and linked practice outcomes. Recheck source access on each request. Exclude unresolved classroom marks and keep topic names separate across materials and classrooms. Normalize each question to a percentage, average the questions per session and topic, then weight the latest session at 40% and the previous estimate at 60%. Start with the first observed score. This is a study heuristic, not a validated measure of proficiency.

Use easy practice below 60%, medium from 60% to below 85%, and hard from 85%. Practice uses Gemini with an authorized source excerpt and a prior question to avoid repeating it verbatim. Give one pending question per learner and topic for up to an hour. Clear the private prompt on submission and retain the outcome separately from rewarded quizzes.

Generate flashcards directly from authorized feedback and excerpts. Retry missed recall in ten minutes. Schedule successive correct recalls after 1, 3, 7, 14 and 30 days, capped at 30. Ratings affect timing and activity only. Default to five daily actions. Use the browser time zone for calendar days. Count graded questions and card reviews toward the goal, and compare question averages over the current and previous seven days. Data derived from a viva expires with it.

## D029 - Scoped assistant access

Use the official MCP SDK with stateless Streamable HTTP at `/api/mcp`. Student account authentication manages grants. Each assistant gets an independent 30-day random bearer key. Store only its digest and grant metadata. Check expiry, account role and scopes on every request and apply existing source and assessment permissions. Revocation blocks subsequent calls. It cannot retract content already shared or cancel an in-flight operation.

Separate materials, progress and creation permissions. Creation can save activities without additional confirmation, so leave all permissions unchecked initially. Do not expose raw files, rubrics or management tools through MCP. Outbound providers and external write confirmations belong to 8B and await provider approval.

## D030 - Google Drive and Calendar through a private MCP adapter

Use the official SDK client and server with in-memory transport inside Express. Only authenticated students can invoke the fixed operations in the Connections screen. No external MCP host or arbitrary target URL is accepted. Drive listing uses drive.readonly for existing files and restricts the interface to PDFs. Calendar uses calendar.events.owned and writes only to the primary calendar. Both permissions are broader than the exposed operations. Each student chooses scopes separately for one Google connection.

Use OAuth authorization code with PKCE, expiring one-use state, an authenticated finish request and AES-256-GCM encrypted refresh tokens. Keep the verifier in the originating tab. Skip access logging on integration routes. Refresh on demand. Disconnect deletes credentials locally before requesting Google revocation. Show a warning if remote revocation fails.

Confirm imports in the UI and reuse private PDF ingestion. Calendar previews expire after five minutes and bind the event to its owner and connection version. Atomically consume the preview before insertion and use its ID as the Google event ID. Check the calendar before retrying an ambiguous provider failure.

## D031 - PDF previews and Google test access

Render the selected file in the browser before upload. Fetch existing PDFs only as their rows enter view, reuse the local PDF.js worker and release object URLs on unmount. This downloads the private PDF for a visible thumbnail and avoids public document URLs. Keep Google in testing and explicitly request account selection at consent.

## D032 - Drive discovery

Send escaped filename prefixes and optional ownership filters to Drive before pagination. Sort by creation time so recently uploaded older documents surface. Keep navigation outside the bounded result list and retain the applied filters across page changes.

## D033 - Study workspace and lecture metadata

Use the existing learning report for dashboard charts and keep motion compatible with reduced-motion settings. Use the current YouTube embed and approved transcript provider for published titles. No new metadata service or credentials are required. Treat contextual labels as fallbacks. Only update the signed-in owner's personal lecture with a matching video ID. Preserve PDF names.
