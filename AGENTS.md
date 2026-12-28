# EduTrace project instructions

- Before introducing or using another external service API, ask the user which provider to use and how they want to configure it. Do not reuse pre-migration API credentials or silently fall back to old integrations.
- The user approved the Gemini key supplied during Phase 1 for generation and embeddings. The user also approved SerpApi for YouTube transcripts with a fresh EDUTRACE_SERPAPI_KEY. The user approved MongoDB Atlas, local Redis with offline fallback, and a new ImageKit account for PDF storage using only EDUTRACE_IMAGEKIT_* settings. Ignore the old SERPAPI_KEY, n8n and legacy ImageKit settings. Never print secrets or request them in chat.
- Keep PHASE.md, PROJECT_CONTEXT.md and DECISIONS.md current. Distinguish implemented features, fixture tests and live verification.
