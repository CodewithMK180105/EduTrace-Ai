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
