# EduTrace AI project context

EduTrace supports YouTube lectures, text PDFs, summaries, contextual chat, selected-content MCQs and rewards.

**External API policy.** Ask the user before adding or reactivating any external service API. Ignore legacy credentials. Approved services include Gemini, SerpApi transcripts, MongoDB Atlas, local Redis and a new ImageKit account for private PDFs. Legacy credentials remain excluded. See [project instructions](AGENTS.md).

## Current state

**Phase 3.5 is complete. Phase 4 is next. Phase 3 is implemented in Personal Learning. A live SerpApi request returned 402 captions. The fresh development database is separate from the old data. Phase 0 remains open.** Use [PHASE.md](PHASE.md) for the completion checklist and [DECISIONS.md](DECISIONS.md) for architectural decisions. Update this summary when implementation, verification, or the next priority changes.

| Area | Current implementation |
| --- | --- |
| Frontend | Next.js and React in [frontend](frontend/). The [Axios client](frontend/src/lib/api.js) calls Express. |
| Backend | [Express server](backend/server.js), MongoDB via Mongoose, and JWT authentication. |
| AI workflows | The [Express client](backend/services/aiClient.js) calls a private [FastAPI service](ai-service/README.md). LangGraph coordinates summaries, chat and MCQs using Gemini through LangChain. SerpApi extraction reads only EDUTRACE_SERPAPI_KEY from backend/.env.local or the process environment. No active n8n calls remain. |
| Knowledge base | [LearningSource](backend/models/LearningSource.js) reuses video IDs. [Retrieval](ai-service/retrieval.py) uses Gemini embeddings and Qdrant. The latest conversation and timestamp links load from the authenticated history endpoint. |
| Documents and scope | Private PDFs up to 8 MB, 500 pages and 500,000 extracted characters. Use the text panel to highlight passages. Summaries, chat and quizzes accept page lists, detected chapter ranges, highlighted text or complete timestamped captions. Selection-specific chats are separate. |
| Access controls | [Classroom routes](backend/routes/classroom.js) and [quiz routes](backend/routes/quiz.js) use shared authorization middleware. |
| Known product gaps | Student classroom details and instructor analytics use mock data. The instructor video management destination is missing. |

## Verification

The latest local checks passed 21 backend tests, 10 Python tests, the Next.js production build, Docker Compose configuration validation, and the [offline smoke test](ai-service/smoke.py). The smoke test runs Express and FastAPI over HTTP, with a synthetic transcript, simulated model, and in-memory persistence. It covers submission through grading and rewards.

The live Gemini run also passed summary generation, two chat turns, quiz generation, grading, rewards and results with synthetic content and in-memory persistence. A live [retrieval check](ai-service/check_retrieval.py) cited 01:12:00 on a synthetic 90-minute timeline and rejected an unrelated question. A [disposable MongoDB check](backend/scripts/checkSources.js) verified repeatable backfill, quiz references, personal and classroom history isolation, and enrollment revocation. A live YouTube transcript was retrieved separately. Docker container startup remains unverified. Application data was not bulk migrated. See the [service instructions](ai-service/README.md) for setup and testing. The supported quiz flow starts in Personal Learning. The legacy /test page still references an unrelated missing endpoint.

The Phase 3 document smoke test used real Gemini, a generated two-page PDF, embedded Qdrant and an isolated MongoDB. It checked owner-only file access, OCR guidance, chapter detection, summary and chat evidence, session separation, page-linked questions, passage selection and deletion. The video interval test uses a synthetic transcript. Frontend verification covers compilation, not a manual browser walkthrough.

## Local storage and configuration

The backend selects MongoDB Atlas for edutrace_v2. Live authentication, reads, registration, sign-in, profile access, private PDF storage and deletion passed. The Atlas smoke test used a synthetic document, simulated Gemini outputs and in-memory Qdrant. It verified cleanup of the temporary records. No existing data was migrated.

The local MongoDB launcher is optional while Atlas is selected. Express runs on port 5050. The frontend defaults to http://127.0.0.1:5050/api. New accounts are required because old user data was not imported. Embedded Qdrant remains the development vector store. No Pinecone account or credentials are required. The launcher passed first-run and repeat authentication checks. Login and profile access passed with isolated fixture users.

## Phase 3.5 verification

A live Gemini test streamed previews and returned cited answers on synthetic content. Redis in WSL and the offline fallback both indexed a generated PDF before chat with simulated AI and temporary persistence. The Redis test checked cache creation and deletion. Docker Desktop was stopped. See [measurements](PHASE.md#measurements-and-verification).

The earlier Atlas PDF test predates the storage change. Alongside local disk and mocked ImageKit tests, `node backend/scripts/checkImageKit.js` passed against the new account. It uploaded a private synthetic PDF, verified a byte-for-byte match over a signed download and deleted the file. This tested the storage adapter directly. No historical files were moved.

## Remaining Phase 0 work

1. Revoke any exposed provider credentials at their source. The old environment file was removed from the Git index. Its history was not rewritten. The new ignored backend/.env.local contains fresh database and JWT settings and the newly supplied SerpApi key.
2. Document API contracts and extend regression coverage across authentication, learning, assessment, and reward flows.
3. Centralize configuration, input validation, error handling, and rate limits.

Phase 0 remains open pending these checks. Phase 1 proceeded with the required FastAPI, Docker Compose and authenticated client work brought forward.
