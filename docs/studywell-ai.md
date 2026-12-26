# Studywell AI integration

## Using the assistant

Sign in with an existing student account and open **Studywell AI**. Select up to five of your study files, enter a topic and choose **Find passages**. Expand a citation to compare the quote with the linked reading copy. Earlier multi-page uploads may lack reliable page boundaries. Search still returns the passage and file. Reimporting the original creates a page-mapped copy.

The revision kit builds editable notes, practice sheets, a review checklist, a formula extract, a concept explorer and editable PowerPoint recall slides from the selected text. Recall cards give hints and verify missing terms. In Quiz studio, adaptive practice uses the last three attempts on the same material. It prioritizes previously missed passages, then unseen material, then correct answers. A previous score of at least 80% moves practice to advanced difficulty.

The paper comparison tool counts distinct papers with matching normalized wording. Students review extracted questions and enter the source year. Labels from Low Priority through VVIMP describe frequency within that set. The planner saves exam dates, passing marks and target marks and uses weekly study availability. Performance shows recorded study minutes, quiz history, module checklist progress and a recommended next task.

## Server configuration

The Sites deployment uses the existing Worker, D1 database and object bucket. The FastAPI deployment uses the same gateway modules through a bounded Node.js 24 subprocess and the same SQLite file as the authenticated Python API. Docker includes the Node runtime. A native installation needs both Python and Node.js 24 on PATH at runtime.

Set credentials in the hosting service's secret environment, or in the environment of the self-hosted server process. Use an exact model ID available to your provider account. Configure one or more rows below. The owner can reorder providers, override standard and advanced model IDs, set daily plan limits, set guidance for assessed work and disable model chat at **/admin → Studywell AI settings**. Sites environment changes take effect after deployment. Restart the server for a native deployment.

| Provider | Required environment | Optional |
| --- | --- | --- |
| OpenAI | AI_OPENAI_KEY and AI_OPENAI_MODEL | AI_OPENAI_ADVANCED_MODEL |
| Gemini | AI_GEMINI_KEY and AI_GEMINI_MODEL | AI_GEMINI_ADVANCED_MODEL |
| Anthropic | AI_ANTHROPIC_KEY and AI_ANTHROPIC_MODEL | AI_ANTHROPIC_ADVANCED_MODEL |
| Groq | AI_GROQ_KEY and AI_GROQ_MODEL | AI_GROQ_ADVANCED_MODEL |
| Ollama or compatible server | AI_OLLAMA_URL and AI_OLLAMA_MODEL | AI_OLLAMA_KEY and AI_OLLAMA_ADVANCED_MODEL |

For Ollama, install and start Ollama on your server, pull the selected model and set AI_OLLAMA_URL to its trusted base URL, for example http://127.0.0.1:11434 when both processes share a host. The adapter adds /v1/chat/completions. The hosted Worker needs a reachable authenticated HTTPS endpoint. The separate self-hosted quiz generator continues to support its earlier STUDYWELL_OLLAMA settings.

AI_MEMORY_KEY is a 64-character hexadecimal secret, generated once per installation. Generate one with a cryptographic secrets manager or `openssl rand -hex 32` and store it separately from database backups. The hosted installation has this secret. Losing or changing it makes saved conversations unreadable. Configure a provider only after reviewing its age eligibility, data terms, retention and regional availability for your student population.

## Gateway and privacy

The model receives the question, the requested teaching mode and language, a bounded recent conversation window, a short list of earlier topics and the selected retrieved passages. Academic personalization is a separate opt-in for course details, recorded quiz scores, completed revision tasks, study availability and exams. A provider receives a request only after the user consents. The gateway uses the currently consented providers in the owner's fallback order. It stops fallback after streaming visible content to avoid combining two answers. Authentication failures, provider errors and quota limits are surfaced.

Document retrieval combines term weighting and cosine similarity using locally trained 48-dimensional word-context vectors. The index is cached in SQLite, capped at 1,600 terms per material and scoped to the file owner. These statistical vectors work best in the language of the material. The gateway has no general web-search or code-execution tool. Research mode uses uploaded sources and can also search Crossref when the student consents to sending a search topic. Model answers need human verification.

Memory is off initially. Enabling it saves learning preferences, language and subsequent chats. Chat titles, messages, quotations and preferences use AES-256-GCM with fresh IVs and owner-bound associated data. A version check protects against concurrent append conflicts. Disabling memory erases saved conversations and preferences. A database trigger deletes the derived search index with its material. Model metadata for quota and aggregate usage remains. Previously saved conversations can contain excerpts from a subsequently deleted file, and can be deleted independently.

The owner sees aggregated model usage, recorded token counts and mean response times. Per-model prices entered by the owner calculate estimates for subsequent requests with reported token counts. Provider invoices determine actual charges. Students can send a response excerpt they review to the existing support inbox. Administrative setting changes use the existing audit trail.

## Storage and verification

Migration 0007 adds ai_settings, ai_memory, ai_chats, ai_usage and ai_vectors with owner/date indexes and index cleanup. Existing account IDs, academic records and original uploads are preserved. New PDF uploads keep page boundaries and merge recognized text into sparse pages. DOCX and PPTX import text to a searchable PDF reading copy. Native Word pagination, slide graphics and embedded media are outside this importer.

Run `npm ci`, `npm run build` and `npm test`. Run `python -m unittest discover -s tests -p 'test_*.py'` with requirements installed. Integration tests use isolated SQLite databases, document fixtures and simulated provider transport to exercise rate limits, stream parsing and errors. The mobile/desktop browser check exercised authenticated search, reading and reopening a saved conversation, and streaming Markdown/math against a local transport fixture. Production provider inference requires provider configuration.

## Operating limits and remaining work

The daily model caps default to 20 for free accounts and 100 for active premium access. Source search and source study tools do not consume this budget. The abuse cap is 12 model requests per minute per account. Providers enforce their own quotas and fees. Default upload limits are 8 MB for free accounts and 16 MB for premium accounts. The owner can configure each limit up to 24 MB. The existing 150-page and 180,000-character processing bounds also apply. Request and storage limits apply on both deployments. Local doc parsing and OCR consume client CPU. Voice dictation requires a browser supporting on-device speech recognition and an installed language pack. Read-aloud uses the browser's available voices.

The direct owner panel controls uploaded file size, source count, advanced model access and mock length by tier. Printed-text OCR is bundled for English, Hindi, Marathi, Gujarati and Tamil. An owner can enable image inference by setting a compatible model in AI_OPENAI_VISION_MODEL, AI_ANTHROPIC_VISION_MODEL, AI_GEMINI_VISION_MODEL, AI_GROQ_VISION_MODEL or AI_OLLAMA_VISION_MODEL alongside the base provider configuration. Model support and prices depend on the selected provider. Image sharing requires explicit consent. Device chat is offered only where a compatible language model is already installed. The optional response cache uses consented, user-bound encrypted storage and expires after five minutes.

Migration 0008 adds account_erasure and erasure_files for reviewable deletion and retryable cleanup. Source-grounded timed mock attempts reuse the account's existing record storage.

The [current release checklist](continuation.md) lists verified features, quality checks still required and remaining work.

The design uses source selection and navigable evidence alongside the conversation, informed by the public [Gemini Notebook chat guide](https://support.google.com/gemininotebook/answer/16179559).

### Version 16 release checks

37 JavaScript tests and 25 Python tests passed. Chromium verified the authenticated assistant at 390 px and 1440 px, including persistent history, page citations, streamed transport, Markdown math, and downloading a slide deck and importing it again as a searchable PDF. The production npm dependency audit reported zero known advisories at verification time. The export path uses a fixed, bundled PowerPoint template and the existing ZIP library.

A local retrieval microbenchmark on 144,000 characters of repeated fixture text took 43 ms to build the index. Across 40 warm queries the median retrieval time was 10 ms and the 95th percentile was 16 ms. The benchmark excludes database I/O, provider inference and network latency. It does not establish production capacity.
