# EduTrace AI service

Express sends timed lecture segments to this private FastAPI service. Gemini provides embeddings and generation. Transcript processing is local. YouTube extraction stays in Express and requires SERPAPI_KEY.

## Local setup

Use Python 3.11 and Node.js with the backend dependencies installed. From the repository root in PowerShell, run the following once. Keep an existing virtual environment and configuration if already present.

```powershell
py -3.11 -m venv ai-service/.venv
ai-service/.venv/Scripts/python.exe -m pip install -r ai-service/requirements-dev.txt
if (!(Test-Path ai-service/.env)) { Copy-Item ai-service/.env.example ai-service/.env }
```

Set a long random `AI_SERVICE_TOKEN` and your `GEMINI_API_KEY` in the ignored `ai-service/.env`. The local Express client reads the shared token from this file if absent in its environment. Deployments should inject the same token into both services and keep the Gemini key on the Python side. Set `AI_SERVICE_URL` for a remote service and use private networking with TLS.

Start the service in its own terminal.

```powershell
ai-service/.venv/Scripts/python.exe -m uvicorn main:app --app-dir ai-service --host 127.0.0.1 --port 8000
```

Alternatively, run `docker compose up --build ai-service`. Start the existing backend and frontend separately. Restart the service after changing credentials or model settings.

## Verification

Run from the repository root.

```powershell
npm.cmd --prefix backend test
ai-service/.venv/Scripts/python.exe -m pytest ai-service -q
ai-service/.venv/Scripts/python.exe ai-service/smoke.py
```

The smoke test starts temporary loopback servers, uses the real Express routes and LangGraph workflow, and substitutes in-memory persistence, a synthetic transcript, and fixture model output. It checks summary, two chat turns, quiz generation, grading, rewards and results.

To exercise Gemini, run `ai-service/.venv/Scripts/python.exe ai-service/smoke.py --live`. This sends synthetic content to the provider and can incur usage charges. Neither mode needs MongoDB or SerpAPI. Live mode checks response structure and grading, not the factual quality of generated questions.

## HTTP contract

All routes require an Authorization header containing a Bearer service token. Every POST accepts a nonempty `segments` list with text, startTime and endTime in seconds.

| Route | Additional input | Result |
| --- | --- | --- |
| GET /ai/health | None | ok and providerConfigured, which checks key presence only |
| POST /ai/transcript/process | None | Normalized raw text and ordered segments |
| POST /ai/summary/generate | None | text and evidence segment |
| POST /ai/chat | scope with sourceId and access, question, optional history of up to 12 messages | text and optional evidence |
| POST /ai/quiz/generate | count from 1 to 25, difficulty of easy, medium or hard | mcqs with four options, correctAnswer, explanation and evidence |

The summary and quiz graph uses the whole transcript up to 500,000 characters and 30,000 segments. It derives evidence from segment indices and checks question count, uniqueness, options and answer labels. It retries invalid output once. Generation timeouts default to 60 seconds per call and the Express request timeout defaults to 130 seconds. Increase AI_CLIENT_TIMEOUT_MS if increasing AI_TIMEOUT_SECONDS.

A 401 indicates a token mismatch, 413 or 422 indicates invalid input, 502 indicates invalid model output, 503 indicates provider or service unavailability, and 504 indicates timeout. Provider usage is logged as token counts. Do not log tokens, prompts or answers.

## Phase 2 retrieval

Local runs use a single process and persist Qdrant under ai-service/.qdrant. Treat this directory as private lecture data. Docker Compose starts Qdrant with a named volume accessible inside the Compose network. For a separate server set QDRANT_URL and, where required, QDRANT_API_KEY. Use TLS for remote connections. Keep the service token and Qdrant credentials off the frontend.

The chat route builds an index on the first question using gemini-embedding-2 with 768 dimensions. Chunks target at most 1,100 characters and span less than 90 seconds between segment starts. Each stores original timings, ownership scope and a revision hash. RETRIEVAL_MIN_SCORE defaults to 0.3 for cosine similarity. Tune this threshold against representative lectures. Chat uses up to five matching chunks. Only the current source, owner or classroom, and revision qualify. POST /ai/sources/remove takes the authorized sourceId and access fields and deletes that scope's vectors.

New uploads register automatically. For existing videos, asking a question registers metadata on demand. To populate all metadata in a chosen database, verify the backend MongoDB configuration first, then run node scripts/backfillSources.js from backend. This writes LearningSource records without embedding material or modifying existing videos or quizzes.

Additional checks from the repository root:

- node backend/scripts/checkSources.js starts a private temporary local mongod on loopback, checks migration and access, then removes its fixture database. It requires mongod on PATH.
- ai-service/.venv/Scripts/python.exe ai-service/check_retrieval.py uses real Gemini embeddings and chat with synthetic passages. It may incur provider charges and uses an in-memory Qdrant index.
- The offline Python suite also checks 900 segments, citation timestamps, vector reuse, revision replacement, deletion and isolation.

## Phase 3 document and range selection

Install the updated requirements to include pypdf. Express accepts authenticated application/pdf uploads at POST /api/personal/pdf?title=... and serves the private original at GET /api/personal/pdf/:id/file. FastAPI processes raw bytes at POST /ai/pdf/extract in a local subprocess with a 30-second timeout. The scanner accepts text PDFs up to 8 MB, 500 pages and 500,000 extracted characters. Scanned pages need OCR.

For summaries, quizzes and chat, omit selection for the whole source. For video use {"selection":{"start":15,"end":45}} in seconds. For a PDF use {"selection":{"pages":[2,4,5]}} or provide passage inside selection alongside a single page. POST /api/chat/:videoId/history accepts the same selection. Selection checks happen in Express before any embedding or generation. Each selected conversation has its own history and index. PDF citations refer to physical page numbers starting at one.

Run ai-service/.venv/Scripts/python.exe ai-service/smoke.py --documents from the root for the offline document test with a local mongod. Add --live only to exercise the approved Gemini API with synthetic PDF text; this can incur usage charges. No external document service is required.

## Phase 3.5 chat

POST /ai/sources/index accepts the authorized source and returns a revision and chunk count. POST /ai/chat accepts these in reference alongside sourceId, access, question and history. HTTP 409 requests reindexing. Express retries once. Use `/ai/chat?stream=true` for FastAPI or send `Accept: application/x-ndjson` to Express for streaming previews. Only the final validated answer is suitable for persistence.

Run benchmark.py with the service virtual environment for the offline comparison in [PHASE.md](../PHASE.md).

## Phase 4 assessment API

Authenticated POST /ai/quiz/generate accepts count, segments, difficulty, language and bloom. POST /ai/quiz/written accepts segments, ordered kinds, marks per question, difficulty, language and bloom. Both provide source-derived evidence. Written items include private expectedAnswer and rubric fields.

POST /ai/quiz/grade accepts language and nonblank responses with question, expectedAnswer, evidence, rubric and answer. Each grade returns zero-based criterion indices, scores, feedback, uncertainty and a revision suggestion. Invalid model marks retry once before HTTP 502. Express handles ownership, timers, blank answers, totals and rewards.

Use `check_assessment.py` for opt-in live Gemini generation and grading on synthetic examples. Use `smoke.py --assessment --live` for the mixed PDF path with disposable MongoDB. Both can incur Gemini charges.
