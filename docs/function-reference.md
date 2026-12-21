# Class Management Tools — Function Reference & Local AI Delegation Guide

> **Purpose:** Complete tiered capability catalog of **Class Management Tools**, mapping every user-facing tool, workflow, shared service, IPC module, worker, and local server to its underlying JS entry points, IPC channels, input/output types, and suitability for delegation to a local AI.

---

## Legend & Classification Scheme

### Local AI Delegation Tiers

| Tier | Meaning | Typical Examples |
|---|---|---|
| **Already Local AI** | Already implemented using local/offline AI (ONNX/Transformers.js, `llama.cpp` GGUF sidecar, Whisper STT, Piper TTS, Tesseract OCR). | AI Studio, Board AI suggestions, Whisper dictation, OCR handwriting recognition |
| **Good Candidate** | Currently manual or template-based, well-suited for delegation to a local SLM/STT/OCR/TTS model without risking deterministic data integrity. | Report drafting, question generation, rubric comments, tagging/categorization, summarization, lesson phase drafting |
| **Hybrid** | Core storage/math/validation must stay deterministic, while a local AI can assist with drafting, extraction, fuzzy matching, or natural-language query/explanation. | Grade Sheet reports, Document-to-Wordbank extraction, Database import mapping, Competence mapping, Distant reading |
| **Keep Deterministic** | Exact arithmetic, UUID/roster integrity, file I/O, IPC security, sync/backup, timers, rendering, or real-time 60fps UI control. Do **not** delegate to an LLM. | Grade averages, roster UUID mutations, backup/zip/sync, WebSocket relays, presentation mirrors |

### Feature Gate Marker

Capabilities marked `[Dev Gate: <key>]` are controlled by `js/shared/dev-features.js` (`gcSecDevFeatures` in General Config) and are hidden unless `showDevFeatures` is enabled.

### Architecture Quick Facts

- **Execution Model:** Vanilla HTML/CSS/JS inside Electron (`electron-main.js` + `electron-preload.js` + `electron-bridge.js`) with browser fallback where `window.electronApi.isElectron` is `false`.
- **Single Source of Truth:** `user/class-groups.js` (classes & students, persistent UUIDs), `user/config.js` / `user/app-settings.json`, `user/planner-config.js`, `user/ai-studio-config.json`.
- **Local AI Runtime:** Single shared hidden host window (`pages/ai-host.html`) orchestrated by `js/main/ipc-ai-host.js`, switching between ONNX (`js/workers/slm-worker.js`) and `llama.cpp` GGUF sidecar (`js/main/llama-server-host.js`).

---

## Executive Summary & Local AI Delegation Matrix

| Layer / Area | Modules Covered | Already Local AI | Good Candidate | Hybrid | Keep Deterministic |
|---|---|---:|---:|---:|---:|
| **Core Local AI Infrastructure** | 11 subsystems (AI Host, llama.cpp, Workers, SLM/Whisper/Piper/OCR, AI Studio, Modals, Wordbank AI, Dev Gates) | 15+ capabilities | 1 candidate | 4 hybrid flows | Asset/config/flag plumbing |
| **Teacher Tools** | 26 apps (`launcher.html` + 25 `pages/*.html`) | 18 sub-features | 18+ candidates | 24+ hybrid flows | Core CRUD, math, sync & 60fps UI |
| **Student, Remote & Utility Views** | 11 views (`quiz-player`, `remote`, `viewer`, `audit-console`, etc.) | 3 sub-features | 3 candidates | 3 hybrid flows | Real-time relay, capture & static views |
| **Shared Services** | 42 non-AI modules in `js/shared/*` | 0 (covered in Sec. 1) | 4 candidates | 6 hybrid flows | 32 deterministic core/UI services |
| **Main / IPC / Workers / Servers** | `electron-main.js`, `js/main/*`, `js/workers/*`, `js/server/*` | 4 | 0 | 2 | 22+ |

### Highest-Leverage Next Candidates for Local AI Delegation

1. **Oral Marking Live Feedback & Transcript Summary** (`pages/oral-marking.html`) — Pipe Whisper transcript into SLM to draft criteria-aligned feedback comments and strengths/next steps. *(I/O: audio/transcript -> structured rubric comment draft)*
2. **Schedule Maker Accommodation & Conflict Assistant** (`pages/schedule-maker.html`) — Explain or propose schedule swaps honoring SEN accommodations and prep/exam constraints while keeping slot validation deterministic. *(I/O: roster + constraints -> proposed swap explanation)*
3. **Administrative Groups Incident Narrative Drafting** (`pages/administrative-groups.html`) — Turn structured infraction/action entries into neutral parent/admin summary notes. *(I/O: incident records -> formal draft text)*
4. **Universal Importer Schema & Column Mapping Assist** (`pages/import-tool.html`, `pages/database-converter.html`) — Suggest field mappings for messy CSV/XLSX/JSON headers before deterministic import validation. *(I/O: sample rows/headers -> JSON column map)*
5. **Quick Switcher & Global Search Natural-Language Intent** (`js/shared/quick-switcher.js`, `pages/dictionary.html`) — Expand fuzzy/semantic query terms across wordbanks, lessons, references, and docs. *(I/O: natural query -> ranked keywords/filters)*
6. **Competence Portfolio Gap & Coverage Narrative** (`pages/competence-portfolio.html`) — Summarize under-covered curriculum descriptors and suggest next lesson focus. *(I/O: coverage matrix JSON -> short prose summary)*
7. **Board Distant Reading & Literature Q&A** (`js/board/distant-reading-*.js`) — Layer grounded local SLM Q&A on top of deterministic collocation/stylistic/theme stats. *(I/O: stats + text excerpts -> analytical summary)*
8. **Planner Weekly Overview & Catch-Up Suggestions** (`pages/planner.html`) — Summarize upcoming deadlines, linked tests, and unlinked lessons into a Monday prep brief. *(I/O: week entries JSON -> bulleted prep brief)*

---

## 1. Core Local AI Infrastructure — Deep Reference

> Verified directly against the actual runtime, worker, IPC, modal, and AI Studio source files. Every AI-enabled tool in Section 2 builds on this layer.

### 1.1 Shared AI Host Window & Broker
- **Files:** `pages/ai-host.html`, `js/pages/ai-host.js`, `js/main/ipc-ai-host.js`
- **Exports:** `registerAiHostIpc(ctx)` -> `{ getHostState, purgeIdleAi, warmUpHost }`.
- **IPC Channels:** listener `slm:host-emit`; handlers `slm:host-get-state`, `slm:host-warm-up`, `slm:host-request`, `slm:host-abort`, `slm:get-studio-config`, `slm:save-studio-config`; events `slm:host-command` (to host), `slm:host-event` (broadcast or targeted by `requestTargets` `webContentsId`).
- **Storage:** `user/ai-studio-config.json` (`systemPrompt`, `variationMode`, `enableThinking`, `customPresets`, `presetGroups`, `toolOverrides`, `history`), `user/slm-config.json` (`activeModel`, `device`), `user/models/slm/<modelId>/slm-meta.json`.
- **Behavior:** Hosts a single hidden `aiHostWindow` running `slm-worker.js` and exclusively routes between `'onnx'` and `'llama.cpp'` backends. Terminates & recreates the worker on `switch-model` to free ONNX WASM linear memory. Cleans up on `before-quit` and destroys host if it is the last window. **Tier: Already Local AI.**

### 1.2 Native `llama.cpp` Sidecar & Model/Engine Manager
- **`js/main/llama-server-host.js`** — Exports `getLlamaToolsDir`, `findLlamaServerExecutable`, `findGgufFileInDir`, `createLlamaServerHost(ctx)` (`ensureServer`, `stopServer`, `generate`, `abort`, `clearGpuCache`, `isRunning`, `getActiveModelId`, `getState`).
  - Spawns `llama-server` on `127.0.0.1:<freePort>` with random 24-byte hex bearer API key and OpenAI-compatible SSE `/v1/chat/completions`.
  - Discovery order: `user/tools/llama/`, `ROOT_DIR/tools/llama/`, `ROOT_DIR/bin/`, system `PATH`.
  - Constants: `IDLE_DISPOSE_MS = 10 min`, default `ctxSize = 4096`, `max_tokens = 384`, `temperature = 0.35`, `top_k = 40`, `repeat_penalty = 1.1`.
  - GPU fallback: parses Vulkan/CUDA/Metal/ROCm/SYCL logs; retries partial offload (`floor(totalLayers * 0.5)` or 16, min 4), then CPU-only (`-ngl 0 --device none`, 120s timeout); caches result in `user/llama-gpu-cache.json`.
  - Features: `<think>...</think>` streaming (`chat_template_kwargs.enable_thinking`), `response_format` (`json_schema`/`json_object`), balanced-JSON early stop (`checkBalancedJsonEnd`), retry without extra params on HTTP 400/422/500. **Tier: Already Local AI.**
- **`js/main/ipc-media-ai.js` (Whisper / SLM / Llama sections)** — Exports `registerMediaAiIpc(ctx)`.
  - IPC: `whisper:{list-models,get-config,set-active-model,delete-model,cancel-download,download-model}`; `slm:{list-models,get-config,set-active-model,set-device,rename-model,delete-model,open-models-dir,download-model,inspect-hf-repo,import-hf-model}`; `llama:{get-status,download-engine,delete-engine}` (emits `llama:download-progress`).
  - Built-in **Whisper catalog (3):** `whisper-tiny` (bundled), `whisper-base`, `whisper-small` (`user/whisper-config.json`, `user/models/whisper/`, `modules/stt/`).
  - Built-in **SLM catalog (15):**
    - *ONNX (9):* `slm-ultra` (SmolLM2 360M q8), `slm-gemma3-270m` (q4), `slm-fast` (Qwen2.5 0.5B q8), `slm-qwen3-0.6b` (q8), `slm-gemma3-1b` (q4), `slm-balanced` (Qwen2.5 1.5B q8), `slm-qwen3-1.7b` (q8), `slm-smollm2-1.7b` (q4), `slm-deep` (Qwen1.5 1.8B q8).
    - *GGUF / llama.cpp (6, all Q4_K_M):* `slm-gguf-qwen25-1.5b`, `slm-gguf-qwen25-3b`, `slm-gguf-qwen3-4b`, `slm-gguf-gemma3-4b`, `slm-gguf-llama32-3b`, `slm-gguf-eurollm-1.7b`.
  - Compatibility patchers: `patchOnnxIrVersionSync` (clamps IR > 8 to 8), `patchTokenizerCompatibilitySync` (array BPE merges -> strings). **Tier: Keep Deterministic** (asset/config manager).

### 1.3 Web Workers (`slm-worker.js`, `speech-worker.js`)
- **`js/workers/slm-worker.js`** — Offline Transformers.js `text-generation` worker (`allowRemoteModels = false`, `useBrowserCache = false`).
  - Commands: `init`, `switch-model`, `generate`, `abort`, `dispose`. Emits: `model-loading`, `model-load-progress`, `model-ready`, `model-error`, `generate-token`, `generate-result`, `generate-aborted`, `generate-error`, `disposed`, `worker-log`.
  - Constants: `IDLE_DISPOSE_MS = 10 min`, 1–6 WASM threads via `SharedArrayBuffer`, WebGPU attempted only for `q4`/`q4f16` (CPU WASM fallback), serialized `opQueue`, ChatML fallback, Gemma system-role folding, balanced-JSON stop. **Tier: Already Local AI.**
- **`js/workers/speech-worker.js`** — Offline Transformers.js Whisper `automatic-speech-recognition` worker (`dtype: 'q8'`, `local_files_only: true`).
  - Commands: `init`, `set-model`, `set-language`, `audio-chunk`, `set-vad-threshold`, `unload-model`, `flush`, `reset`, `transcribe-file`, `cancel-file-transcription`. Emits: `init-ready`, `language-changed`, `model-ready`, `model-error`, `vad-state`, `mic-level`, `transcribe-status`, `transcribe-result`, `file-transcribe-*`, `reset-complete`, `worker-log`.
  - Constants: `IDLE_UNLOAD_MS = 5 min`, `16 kHz`, `vadThreshold = 0.010`, adaptive `noiseFloor = 0.004`, 120ms speech trigger / 650ms silence end, 30s file windows split at lowest-RMS 100ms frame in last 4s. Languages: `fr`, `en`, `de`, `it`, `auto`. Includes EN/FR/DE/IT subtitle hallucination filter. **Tier: Already Local AI.**

### 1.4 Renderer Services & Model Modals (SLM, Whisper, Piper TTS, OCR)

| Component | Global / Exports & Key Methods | Storage / IPC / Details | Tier |
|---|---|---|---|
| **SLM Service** (`js/shared/slm-service.js`) | `window.SlmService`: `listAvailableModels`, `getStatus`, `getActiveModel`, `getModelInfo`, `parseParamsBillions`, `isReady`, `isLoading`, `getLoadTiming`, `setActiveModel`, `downloadModel`, `deleteModel`, `renameModel`, `ensureReady`, `warmUp`, `generateText`/`generateStream`, `generateJson`, `extractJsonFromText`, `abort`, `dispose`, `onStatusChange`/`onProgress`, `getTeacherPresets`, `mountStatusBanner`, `getStudioConfig`/`saveStudioConfig`/`onStudioConfigChange`, `composePresetPrompt`, `resolveSystemPrompt`, `resolveGenerationProfile`, `trimToCompleteSentence` | LS `cmt-active-slm-model`, `cmt-ai-studio-config`; Electron `Desktop.slm*` (direct worker fallback in browser). 4 `DEFAULT_PROMPT_PILLS`, 5 teacher presets (`rubric`, `differentiation`, `oral`, `quiz`, `feedback`), variation modes (`focused` 0.1 / `balanced` 0.4–0.55 / `creative` 0.7–0.8), `brief`/`long` lengths. | **Already Local AI** |
| **SLM Model Modal** (`js/shared/slm-model-modal.js`) | `openSlmModelManager`, `closeSlmModelManager`, `slmManagerSelectModel`, `slmManagerDownloadModel`, `slmManagerDeleteModel`, `slmManagerRenameModel`, `syncActiveSlmEverywhere` | Browse/download/activate/rename/delete ONNX & GGUF models, HF repo inspect/import (`slmInspectHfRepo`, `slmImportHfModel`), `llama.cpp` engine controls, device toggle (`slmSetDevice`), open `user/models/slm/`. | **Keep Deterministic** |
| **Speech Transcriber** (`js/shared/speech-transcriber.js`) | `window.SpeechTranscriber`: `start`, `stop`, `reset`, `setLanguage`, `on`, `getState`, `getTranscript`, `isSupported`, `transcribeAudio`, `cancelFileTranscription`, `decodeAudioToArrayBuffer`, `getActiveModel`/`setActiveModel`, `listAvailableModels`, `downloadModel`, `cancelDownload`, `deleteModel`, `setVadThreshold`, `unloadModel`, `purgeIdleWorker` | LS `cmt-active-whisper-model`; IPC `Desktop.whisper*` + `onWhisperActiveModelChanged`. Dual-mode: offline `speech-worker.js` in Electron (AudioWorklet -> ScriptProcessor fallback, 16 kHz) or Web Speech API online. | **Already Local AI** |
| **Whisper Model Modal** (`js/shared/whisper-model-modal.js`) | `openWhisperModelManager`, `closeWhisperModelManager`, `whisperManagerSelectModel`, `whisperManagerDownloadModel`, `whisperManagerCancelDownload`, `whisperManagerDeleteModel` | Wraps `SpeechTranscriber` / `Desktop.whisper*` inside `CmtModal`. | **Keep Deterministic** |
| **Piper TTS Host** (`js/main/piper-tts-host.js`) | `TTS_VOICE_CATALOG`, `getPiperToolsDir`, `getTtsModelsDir`, `getPiperDownloadSpec`, `findPiperExecutable`, `getVoiceModelPaths`, `isVoiceInstalled`, `createPiperTtsHost` | `PIPER_RELEASE_VERSION = '2023.11.14-2'`. **5 voices (~63 MB each):** `en_GB-alba-medium`, `en_US-lessac-medium`, `fr_FR-siwis-medium`, `de_DE-thorsten-medium`, `it_IT-paola-medium`. Persistent warm `--json-input` worker (`IDLE_DISPOSE_MS = 10 min`, 15s timeout) with one-shot spawn fallback (30s). Dirs: `user/tools/piper/`, `user/models/tts/`. | **Already Local AI** |
| **TTS IPC** (`js/main/ipc-tts.js`) | `registerTtsIpc(ctx)` | IPC: `tts:{get-config,set-config,list-models,download-engine,download-model,delete-model,synthesize,abort}` (emits `tts:download-progress`). File: `user/tts-config.json` (`engine`: `auto`/`piper`/`system`, `rate`: 0.5–2.0, `voicesByLang`). | **Already Local AI** |
| **TTS Service** (`js/shared/tts-service.js`) | `window.TtsService` (UMD): `getConfig`, `setConfig`, `listModels`, `invalidateCache`, `sanitizeText`, `splitIntoChunks` (≤240 chars), `detectLanguage`, `speak` (prefetches next chunk), `startStream`/`pushStreamText`/`endStream`, `stop`, `pause`, `resume`, `synthesizeToWav`, `getState`, `isSpeaking`, `onStateChange` | LS `cmt-tts-config`; IPC `electronApi.tts*` / `Desktop.ttsAbort`. Automatic fallback to Web Speech API. | **Already Local AI** |
| **TTS Model Modal** (`js/shared/tts-model-modal.js`) | `openTtsModelModal`, `closeTtsModelModal` | Engine selector (`auto`/`piper`/`system`), speed slider (`0.6–1.5`), Piper download, per-voice preview/activate/download/delete. | **Keep Deterministic** |
| **Offline OCR IPC** (`js/main/ipc-ocr.js`) | `registerOcrIpc(ctx)` | IPC: `ocr:ensure-lang`. `ALLOWED_OCR_LANGS = eng, fra, deu, ita`. Caches `user/ocr-models/<lang>.traineddata.gz` (validates `size > 50000`) from jsDelivr with `tessdata.projectnaptha.com` fallback. | **Already Local AI** |

### 1.5 AI Studio Workspace (`pages/ai-studio.html`)
- **`js/pages/ai-studio.js`** (`window.AiStudioApp`): `init`, `runGeneration`, `continueGeneration`, `sendFollowUp`, `clearChat`, `useAnswerAsInput`, `setContextFromSource`/`clearContextSource`, `copyAnswer`/`copyMessage`/`copyRawText`, `speakMessage`, `getLastAnswerText`, `sendToBoard`, `sendToBoardNodes`, `sendToDocEditor`, `exportAnswer`, preset/group CRUD + filtering, `syncSysPromptField`, `refreshModelChip`, `getConfig`/`saveConfig`, `setAnswerLength`, history CRUD/restore/filter. BroadcastChannel: `cmt-ai-studio`. Handoff LS keys: `cmt-ai-pending-board-note`, `cmt-ai-pending-doc-insert`. **Tier: Already Local AI.**
- **`js/pages/ai-studio-context.js`** (`window.AiStudioContext`): `extractTextFromFile`, `listAppDocuments`, `readAppDocument`, `openAppDocPickerModal` (sets `window._aisPdfjsLib`, reads `docEditorDocs`). **Tier: Hybrid** (text extraction deterministic; feeds SLM).
- **`js/pages/ai-studio-events.js`**: Delegated event wiring launching Launcher, `openSlmModelManager`, `openSystemPromptManager`, `openTtsModelModal`, `initHamburger`. **Tier: Keep Deterministic.**
- **`js/pages/ai-studio-markdown.js`** (`window.AiStudioMarkdown`): `escapeHtml`, `formatAnswerHtml`. **Tier: Keep Deterministic.**
- **`js/pages/ai-studio-pills.js`** (`window.AiStudioPills`): `init`, `render`, `syncActiveStates` (editable prompt pills saved in studio config). **Tier: Hybrid.**
- **`js/pages/ai-studio-voice.js`** (`window.AiStudioVoice`): `init`, `toggleDictation`, `stopListening`, `onGenerationStart`/`onGenerationToken`/`onGenerationEnd`, `isVoiceMode`. LS `cmt-ais-voice-mode`. Connects `SpeechTranscriber` + streaming `TtsService`. **Tier: Already Local AI.**

### 1.6 Shared AI UI, Wordbank AI & Dev Feature Gates

| Component | Global / Key Methods | Storage / BroadcastChannel / Details | Tier |
|---|---|---|---|
| `js/shared/ai-generator-modal.js` | `window.AiGeneratorModal.{open, close}` | Reusable structured generation modal (used by Lesson Creator, Test Creator, Reference Builder). | **Hybrid** |
| `js/shared/ai-studio-popover.js` | `window.AiStudioPopover.create` | Inline AI popover launching `ai-studio.html`, copy, model/system-prompt pickers (used by Board, Doc Editor, Grade Sheet, Participation Tracker). | **Hybrid** |
| `js/shared/ai-system-prompt-modal.js` | `openSystemPromptManager`, `closeSystemPromptManager` | Manages saved system prompt profiles and per-tool assignments. | **Keep Deterministic** |
| `js/shared/ai-report-helpers.js` | `window.AiReportHelpers`: `renderMarkdownToHtml`, `buildSemanticReportHtml`, `resolveSystemPromptForTool`, `createNavAiMarkerController` | Formats AI reports into semantic Light Neobrutalist HTML and drives navbar AI status markers. | **Keep Deterministic** |
| `js/shared/ai-report-options.js` | `window.AiReportOptions`: `loadAllQuestions`, `getQuestions`, `addQuestion`, `removeQuestion`, `getSelectedFocusIds`, `mount`, `setBusy` | `user/ai-report-questions.json` (LS `cmt_ai_report_questions_v1`), BC `cmt_ai_report_questions`. | **Keep Deterministic** |
| `js/shared/ai-warning-banner.js` | `window.AiWarningBanner`: `TASK_PROFILES`, `evaluateModelForTask`, `mount` | 8 task profiles (`minParamsB`/`recommendedParamsB`): `popover-brief` & `quick-vocab` (0.5/1.0), `popover-long` & `ai-studio` (1.0/1.7), `structured-generator`, `ai-report`, `mdb-autofill`, `lt-ai-studio` (1.5/3.0). | **Keep Deterministic** |
| `js/shared/document-wordbank-ai.js` | `window.DocumentWordbankAi`: `scoreEntries`, `groupByRoot`, `buildSimilarityBatches`, `generateTopicWordList`, `refineTopicWordList`, `checkWordsSpelling`, `MIN_RELEVANCE_SCORE` | Batched local-SLM scoring (`DEFAULT_BATCH_SIZE = 35`, clamped 10–60). | **Already Local AI** |
| `js/shared/document-wordbank-extractor.js` | `window.DocumentWordbankExtractor`: `extractRawTextFromFile`, `extractRawTextFromAppTarget`, `listAppDocumentSources`, `linkWordbankToDocument`, `loadExistingWordbankWords`, `sliceTextPassage`, `analyzeTextToWordbank`, `scanTextForTargetWords`, `toTableRows`, `saveWordbankRecords` | Reads/saves `customWordbanks`, sets `window._cmtPdfjsLib`. | **Keep Deterministic** |
| `js/shared/document-wordbank-filters.js` | `window.DocumentWordbankFilters`: `BASIC_STOPWORDS`, `IRREGULAR_LEMMAS`, `getCommonWordSet`, `normalizeInflection`, `compileExcludeRules`, `compileAffixFilter`, `getPresetRules`, `createTokenFilter`, `computeWordStem`, `mergeRootGroup`, `combineEntriesByRoot` | Deterministic NLP stopwords, lemmatization, affix filtering, and root grouping. | **Keep Deterministic** |
| `js/shared/document-wordbank-wizard.js` | `window.DocumentWordbankWizard.open` | Prefs LS `cmt_doc_wb_wizard_prefs_v1`; lists `customWordbanks` (`.js`). | **Hybrid** |
| **AI Preset Auto-Tuning** *(proposed)* | Future extension to `ai-studio-config.json` | Past teacher ratings + task type -> suggested prompt/temperature refinements. | **Good Candidate** |
| `js/shared/dev-features.js` | `window.DevFeatures`: `KEYS`, `getState`, `isEnabled`, `applyVisibility`, `onChange`, `broadcastChange`, `loadFromDisk` | `user/app-settings.json` (fallback `user/config.js`), LS `cmt-general-config`, BC `cmt-dev-features`. Master flag `showDevFeatures` (default `false`). **16 keys:** `ftpSync`, `gdriveSync`, `webdavSync`, `phoneRemote`, `studentInputNote`, `multiplayerHost`, `aiBoard`, `aiDocumentEditor`, `aiGradeSheet`, `aiParticipationTracker`, `aiLessonCreator`, `aiTestCreator`, `aiReferenceBuilder`, `aiCssStudio`, `aiDocumentWordbank`, `boardHandwritingOcr`. | **Keep Deterministic** |

---

## 2. Teacher Tools — Deep Function Reference (`launcher.html` & 25 `pages/*.html` Apps)

> Every function, symbol, IPC call, `BroadcastChannel`, and dev-feature gate below is verified against the actual HTML/JS source files. For **Already Local AI** items, exact prompt/schema behavior is documented. For **Good Candidate** / **Hybrid** items, a concrete **Delegation Spec** describes the proposed local AI input, output, and deterministic guardrail.

---

### 2.1 Hub, Configuration & Setup

#### 2.1.1 Launcher (`launcher.html`)
- **Files:** `js/pages/launcher.js`, `launcher-events.js`, `launcher-calendar.js`, `launcher-event-ctx.js`, `js/launcher/{launcher-config,launcher-sections,launcher-pinned,launcher-recent,launcher-todos-tags,launcher-customize,launcher-unit-explorer}.js`
- **Dev Gates:** None.
- **IPC / `Desktop.*`:** `deleteByPath`, `inspectBoardArchive`, `listByPath`, `onDataChanged`, `openExternal`, `openNative`, `openTool`, `readByPath`, `readJson`, `readText`, `reloadPlannerReminders`, `renameByPath`, `saveBoardArchive`, `saveFiles`, `saveJson`, `saveText`, `showInFolder`; `electronApi.{confirmDefaultDataLocation,getDataLocation,getSyncLocation,openExternal,pickDataLocation,runSync}`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| App grid, collapsible/draggable sections & card customization | `launcher-sections.js`, `launcher-customize.js`, `showPopup`, `persistPopupConfig`, `setAppHidden`, `applyHiddenToolsVisibility`, `setLauncherDensity`, `setLauncherCardSize`, `openApp`, `openHowTo` | `user/launcher-config.js` -> DOM grid | **Keep Deterministic** | Static navigation and saved layout prefs. |
| Sidebar Agenda / Events & live class banner | `sbApplyFilterTab`, `sbLoadEvents`, `sbShowCountPopup`, `sbApplyCount`, `renderLiveClassBanner` | Planner entries JSON -> Today/Tomorrow list | **Hybrid** | Deterministic event list. *SLM add-on:* morning/weekly prep brief summarizing upcoming tests, deadlines, and missing links (`{ events[], todos[] } -> { bullets[], priorities[] }`). |
| Pinned items manager & broken-target checker | `openPinnedItem`, `verifyMissingTargets`, `openQuickPinModal`, `showEditPinDialog`, `sbLoadPinned` | Pin objects -> verified links | **Keep Deterministic** | Exact path/URN verification. |
| Recent documents & content search | `sbLoadDocs`, `openRecentFilesModal`, `rfRunContentSearch`, `rfApplyFilters`, `rfOpenFile` | File index + text -> filtered docs | **Keep Deterministic** | Exact metadata and substring search. |
| To-dos & tags sidebar | `sbReadTodosFile`, `sbSaveTodosFile`, `sbMarkTodoDone`, `sbToggleSubtodoDone`, `sbCreateQuickTodo`, `sbLoadTodos`, `sbLoadTags` | `todos.js` -> task list | **Hybrid** | CRUD stays deterministic. *SLM add-on:* turn a pasted note or agenda item into structured sub-todos with suggested due dates and tags (teacher confirms before save). |
| Embedded Calendar (Day/Week/Month/Year) & quick event creation | `renderDayView`, `renderWeekView`, `renderMonthView`, `renderYearView`, `saveQuickPlannerEvent` | `planner-config.js` -> calendar grid | **Keep Deterministic** | Exact dates, holidays, and slot collisions. |
| Event context menus & cross-tool slot launch | `createAndOpenBoardFile`, `openBoardSessionFile`, `openGradeSheetForSlot`, `openClassManagementForSlot`, `openLessonPlanForSlot`, `showDeadlineContextMenu`, `showEventCtx` | Slot UUID -> target tool window | **Keep Deterministic** | Referential cross-tool routing. |
| Unit Explorer modal (resources by tag & student dossiers) | `openUnitExplorerModal`, `switchUeNavTab`, `ueSelectTag`, `ueRenderResources`, `ueLoadDossiers`, `ueRenderDossiersList` | Tag/student index -> grouped cards | **Hybrid** | Resource grouping deterministic. *SLM add-on:* summarize a unit's readiness across linked lessons, tests, and Board files. |
| Customize modal & config import/export | `openCustomizeModal`, `renderSectionOrderList`, `updateCalPref`, `launcher-config.js` (`load`, `save`, `update`, `reset`, `exportJson`, `importJson`) | Config JSON -> persisted settings | **Keep Deterministic** | Exact schema persistence. |
| First-run welcome, startup sync conflict modal, setup wizard badge & tour | `checkStartupSync`, `runSyncFromLauncher`, `openModalWithConflicts`, `checkFirstRunWelcome`, `checkSetupWizardFirstRun`, `updateLauncherWizardBadge`, `startLauncherTutorial`, `initDataSyncListeners` | Sync pairs / first-run flag -> modals | **Keep Deterministic** | Data location and sync conflict safety. |

---

#### 2.1.2 General Config (`pages/general-config.html`)
- **Files:** inline script in `pages/general-config.html`, `js/pages/general-config-sync.js`, `general-config-sync-compare.js`, `general-config-export-css.js`
- **Tabs (`window.gcSetTab`):** `general`, `startup`, `exports`, `storage`, `sync`, `ai-remote`, `system` (+ `gcExpandAll`, `gcCollapseAll`, `startGcTutorial`).
- **Dev Gates:** `ftpSync` (`#ftpSyncSection`), `gdriveSync` (`#gdriveSyncSection`), `webdavSync` (`#webdavSyncSection`).
- **IPC / `Desktop.*`:** `auditOpenConsole`, `auditSetStartOnLaunch`, `backupZip`, `getWindowPresets`, `onDataChanged`, `openTool`, `readJson`, `remoteConfigRead/Save`, `resetFolders`, `resetSyncBaseline`, `saveJson`; `electronApi.{applyMergeChoices,applySyncChoices,auditIsEnabled,clearSyncLog,cloudApplySyncChoices,cloudReadSyncPair,deleteBakFiles,drive*,ftp*,getAutoSync,getBackupLocation,getDataLocation,getSeedConflicts,getSyncLocation,getSyncLog,listBakFiles,migrateDataLocation,openCrashDumpsDir,pickBackupLocation,pickDataLocation,pickSyncLocation,readSyncPair,resetDataLocation,resetSyncBaseline,restoreBakFile,runBackup,runSync,setAutoSync,setBackupFormat,setBackupSchedule,setStartupSync,setUsbSync,webdav*}`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Identity & general settings | `gcSecIdentitySection`, `buildConfigJsContent`, `patchLauncherSettings` | Form fields -> `config.js` | **Keep Deterministic** | Language, title, and global flags. |
| Startup layout & window presets | `gcSecStartupSection`, `refreshStartupPresets`, `persistStartup`, `updateLayoutUI` | App list + splits -> presets JSON | **Keep Deterministic** | Deterministic window geometry. |
| Export CSS themes & export roots | `gcExportCssSection`, `gcExportRootsSection`, `general-config-export-css.js` (`refreshStylesList`, `buildPerAppGrid`, `syncValuesInPlace`), `renderGcExportRoots`, `patchExportSettings` | Theme map & paths -> settings JSON | **Keep Deterministic** | Asset path & style selection. |
| Data location, migration, backups & archiving wizard | `refreshCurrentPath`, `buildConflictModal`, `openMergeModal`, `showMigrateSection`, `gcOpenArchivingWizard`, `.bak` list/restore/delete | Folder paths / archives -> disk ops | **Keep Deterministic** | High-stakes filesystem integrity. |
| Local folder sync & structured diff/merge | `refreshSyncPath`, `doSync`, `doMirrorAppToSync`, `doMirrorSyncToApp`, `refreshSyncLog`, `buildSyncConflictModal`, `setSyncBulkAction`, `collectSyncDecisions`, `window.SyncCompareModal` (`openCompareModal`, `computeDiffHunks`, `assembleMergedText`, `parseStructuredPayload`, `validateStructuredOutput`) | File pairs -> validated merged text | **Hybrid** | Exact diff/merge/validation stays deterministic. *SLM add-on:* plain-language explanation of what changed in a conflict hunk (read-only, never auto-writes). |
| Cloud sync providers (`ftpSync`, `gdriveSync`, `webdavSync`) | `refreshFtpConfig`, `refreshDriveConfig`, `setDriveConnectedState`, `refreshWebdavConfig`, `runCloudProviderSync` | Credentials + files -> remote transfer | **Keep Deterministic** | Credentials and binary transfer. |
| Remote server & AI model status panels | `refreshRemoteServerConfig`, `gcRefreshWhisperModel`, `gcRefreshSlmModel`, `gcRefreshTtsStatus` | Config/disk -> status indicators | **Keep Deterministic** | Engine & token management. |
| Diagnostics, crash dumps, dev-feature toggles & app reset | `gcOpenCrashDumps`, `getDevFeaturesMapFromUI`, `applyDevFeaturesMapToUI`, `updateDevFeaturesVisibility`, `saveDevFeaturesState`, `openResetModal`, `initResetApp` | Settings/logs -> flags/reset | **Keep Deterministic** | Safety-critical diagnostics and destructive reset. |

---

#### 2.1.3 Setup Wizard (`pages/setup-wizard.html`)
- **Files:** `js/pages/setup-wizard.js`, `js/shared/wizard.js`
- **Dev Gates:** None.
- **IPC / `Desktop.*`:** `openTool`, `readByPath`, `readText`, `saveText`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| 7-pillar onboarding checklist & auto-detection | `detectAllSteps`, `renderProgress`, `renderStepStatuses`, `swToggleStep`, `swToggleAccordion`, `swOpenTool`, `swLoadSampleData`, `swRemindLater`, `swFinishAndClose`, `startSwTutorial` | User files check -> checklist state | **Keep Deterministic** | Exact completion checks across `config.js`, `class-groups.js`, `planner-config.js`, `plans.js`. |
| Step 1: Language & storage | `checkStep1`, `swSaveStep1` | Lang/path -> config | **Keep Deterministic** | Core settings. |
| Step 2: Quick class roster add | `checkStep2`, `loadExistingClassesDisplay`, `swQuickAddClass` | Class/student names -> `class-groups.js` | **Keep Deterministic** | UUID roster creation. |
| Step 3: Semester dates & holidays | `checkStep3`, `swSaveSemesterDates` | Dates -> `planner-config.js` | **Keep Deterministic** | Exact date ranges. |
| Step 4: Weekly timetable & period hours (45/50/60 min) | `checkStep4`, `swSavePeriods` | Preset/times -> planner config | **Keep Deterministic** | Exact clock intervals. |
| Step 5: Grading scales (Swiss/French/US/Percent) | `checkStep5`, `swSaveGradingScale` | Scale preset -> settings | **Keep Deterministic** | Exact formula presets. |
| Step 6: Observation chips & classroom roles | `checkStep6`, `swSaveChipsAndRoles` | Preset items -> config | **Keep Deterministic** | Configurable presets. |
| Step 7: Classroom layout (Grid/U-Shape/Pods) | `checkStep7`, `swSaveRoomLayout` | Layout type -> `class-plans/plans.js` | **Keep Deterministic** | Exact seat geometry. |

---

### 2.2 Rosters, Data Management & File Operations

#### 2.2.1 Group Editor (`pages/group-editor.html`)
- **Files:** inline script in `pages/group-editor.html`, `js/pages/group-editor-events.js`
- **Dev Gates:** None.
- **IPC / `Desktop.*`:** `deleteByPath`, `listByPath`, `migrateClassUuids`, `onDataChanged`, `openTool`, `readByPath`, `readJson`, `readText`, `renameByPath`, `saveJson`, `saveText`; `electronApi.goToLauncher`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Master class/student roster CRUD & UUID generation | `loadGroups`, `loadStudentRoster`, `saveStudentRoster`, `migrateToStudentRoster`, `buildGroupsFileContent`, `saveGroupsToFile`, `persistGroupsToUserFile`, `generateGroupUuid`, `generateStudentUuid` | Roster objects -> `class-groups.js` & `students.js` | **Keep Deterministic** | Single source of truth; UUID integrity is critical across every tool. |
| Class & student modals, half-groups & cross-tool sync | `openAddGroupModal`, `addNewGroupRow`, `openGeEditModal`, `applyGeEditModal`, `openGeStudentsModal`, `buildHalfGroupChips`, `openGroupCompetencePortfolio`, `syncGroupToAdministrativeGroups`, `syncGradeSheetRenames` | Modal edits -> synced rosters | **Keep Deterministic** | Exact rename propagation and ID links. |
| Active context, Planner terms & holidays | `openActiveContextModal`, `getTermsPerYear`, `onTermsPerYearChange`, `loadPlannerConfig`, `renderPlannerTermsList`, `openPlannerTermForm`, `savePlannerTerm`, `deletePlannerTerm`, `syncFromPlanner`, `applyPlannerSemester` | Term dates -> `planner-config.js` | **Keep Deterministic** | Shared date boundaries. |
| Group/semester archiving & end-of-semester prompt | `archiveGroup`, `unarchiveGroup`, `archiveSemester`, `checkEndOfSemesterPrompt`, `eosArchive`, `eosDismiss` | Group state -> archive flag/file | **Keep Deterministic** | Reversible data lifecycle. |
| CSV export & import with student reconciliation | `exportCsv`, `confirmExportCsv`, `triggerCsvImport`, `handleCsvImport`, `parseCsvImport`, `reconcileStudentMatches`, `applyCsvImport` | CSV rows <-> roster UUIDs | **Hybrid** | Writing/merging stays deterministic. *SLM add-on:* fuzzy match ambiguous imported names (e.g., accents, swapped first/last, nicknames) and suggest confidence scores for teacher confirmation. |
| Duplicate detection & merge modal | `checkAndMergeDuplicateStudents`, `mergeSelectedStudents`, `openMergeModalWithGroups`, `applyStudentMerges` | Student pairs -> merged UUID record | **Keep Deterministic** | Safe explicit user confirmation before merging IDs. |
| All Students directory (filter, archive, bulk delete) | `openAllStudentsModal`, `renderAllStudentsTable`, `deleteSingleStudent`, `toggleArchiveSingleStudent`, `deleteSelectedStudents`, `archiveSelectedStudents`, `deleteAllUnassigned`, `archiveAllUnassigned` | Selection -> roster updates | **Keep Deterministic** | Destructive bulk operations require exact determinism. |

---

#### 2.2.2 Import Tool (`pages/import-tool.html`)
- **Files:** `js/pages/import-tool.js`, `import-tool-events.js`, 17 modules in `js/import-modules/` (`admin-groups`, `books`, `class-groups`, `competences`, `dictation`, `documents`, `error`, `gapfill`, `grade-sheet-criteria`, `grammar`, `quiz`, `quote`, `sentence`, `sounds`, `story`, `students`, `wordbank`), plus `js/shared/document-wordbank-{wizard,filters,extractor,ai}.js`.
- **Dev Gates:** None directly in `import-tool.html` (Document-to-Wordbank wizard uses `aiDocumentWordbank` internally).
- **IPC / `Desktop.*`:** `listFiles`, `openTool`, `pickAndCopyFiles`, `readText`, `saveText`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| 5-step import wizard shell & destination config | `window.ImportTool`, `goNext`, `goBack`, `goToStep`, `resetWizard`, `validateStep1/2/3`, `buildDestCards`, `selectModule`, `openDestConfigModal`, `confirmDestConfigModal`, `setWbMode`, `setGroupMode` | Wizard state -> target module config | **Keep Deterministic** | Step orchestration and target path setup. |
| File upload, header/start row controls & raw preview | `setupDropZone`, `handleFile`, `clearFile`, `buildStartRowControls`, `onStartRowSelectChange`, `buildRawPreview` | CSV/XLSX/JSON -> row matrix | **Keep Deterministic** | Binary/text parsing via SheetJS & `import-utils.js`. |
| Column mapping UI & live preview | `buildMappingUI`, `updateMappingPreview`, `toggleRowExclusion` | Headers + sample rows -> field map | **Good Candidate** | *SLM Spec:* Feed column headers + 3 sample rows + target module schema -> return JSON `{ fieldMap: { targetField: sourceColIndex }, confidence, warnings }`. Teacher reviews before Step 4. |
| Conflict preview, bulk decisions & structured commit | `buildPreviewAndConflicts`, `buildPreviewTable`, `applyBulkConflict`, `runImport` | Mapped rows -> CMT data files | **Keep Deterministic** | Duplicate detection, UUID preservation, and safe writes. |
| Direct file-copy import (media/documents) | `runFileCopyImport`, `pickAndCopyFiles` | Binary files -> `user/` folders | **Keep Deterministic** | Filesystem copy. |
| Document-to-Wordbank AI wizard launch | `openDocWordbankWizardFromImportTool`, `document-wordbank-ai.js` | Document text + theme -> scored wordbank JSON | **Already Local AI** | Deterministic extraction + batched local SLM relevance scoring. |

---

#### 2.2.3 Database Converter (`pages/database-converter.html`)
- **Files:** inline script in `pages/database-converter.html`, `js/pages/database-converter-events.js`
- **Dev Gates:** None.
- **IPC / `Desktop.*`:** `clipboardWriteText`, `saveBlob`, `saveFile`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| 3 workflow modes (`convert`, `cmt`, `clean`) | `selectWorkflowMode`, `resetToTaskChooser`, `goToStep` | Mode selection -> wizard flow | **Keep Deterministic** | UI routing. |
| Multi-format parsing (CSV/TSV, XLSX, JSON, XML, HTML, Markdown, SQL) | `processUploadedFile`, `parseWorkbookBuffer`, `handleSheetChange`, `loadSheetData`, `handlePasteParse`, `parseRawText`, `parseDelimitedText`, `jsonToAoA`, `parseXmlOrHtml`, `parseMarkdownTable`, `parseSqlInserts`, `loadSampleData` | Raw file/text -> array-of-arrays | **Keep Deterministic** | Exact deterministic parsers. |
| Schema editor & column transforms | `handleHeaderRowChange`, `applyHeaderRow`, `inferColumnType`, `toggleColumnIncluded`, `updateColumnName`, `updateColumnType`, `updateColumnTransform`, `moveColumn`, `applyTransform` | Table matrix -> transformed schema | **Hybrid** | Applying transforms is deterministic. *SLM add-on:* detect inconsistent formatting, suggest cleaning rules (trim, case, split full names, date format), or auto-label unnamed columns. |
| CMT model preset matrix & smart header mapping | `handleModelPresetChange`, `autoMatchCurrentModelHeaders`, `renderModelMatrix`, `applyAppSmartMapping` | Headers -> CMT model fields | **Good Candidate** | *SLM Spec:* When deterministic alias matching leaves unmapped columns, prompt SLM with headers + 2 sample rows + target CMT model schema to propose remaining mappings. |
| Preview studio (search, paginate, layout, density) | `handleTableSearch`, `handleRowsPerPageChange`, `changePage`, `toggleStudioLayout`, `setTableDensity`, `renderDataPreview`, `switchPreviewTab` | Data matrix -> preview table | **Keep Deterministic** | Fast client-side table rendering. |
| Export targets (10 standard + 6 CMT formats) | `selectTargetFormat`, `updateOutput`, `exportConvertedFile`, `fallbackBrowserDownload`, `copyOutputToClipboard` (`csv`, `xlsx`, `json`, `tsv`, `ods`, `jsonl`, `sql`, `xml`, `html`, `markdown`, `app-grade-criteria`, `app-competences`, `app-class-groups`, `app-wordbank`, `app-quiz`, `app-admin-groups`) | Transformed matrix -> output file | **Keep Deterministic** | Exact serialization and formatting. |

---

#### 2.2.4 Manage Database (`pages/manage-database.html`)
- **Files:** `js/pages/manage-database.js`, `manage-database-bootstrap.js`, `manage-database-events.js`, `manage-database-import-modal.js`, `manage-database-ai-prompt.js`, `mdb-ai-service.js`, 20 modules in `js/manage-database/`
- **Dev Gates:** `aiDocumentWordbank` (gates AI Book Finder card, DB Verifier AI Check, and Document-to-Wordbank entry).
- **IPC / `Desktop.*`:** `deleteByPath/File`, `exportDocx`, `getPdfExportSettings`, `listByPath/Files`, `onDataChanged`, `openNative/Tool`, `printPdf`, `readBoardArchive/ByPath/Json/Text`, `renameByPath/File`, `saveBlob/Text/ToDisk`, `showInFolder`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Schema-driven AI autofill (field / cell / form / record / batch) | `MdbAi` (`mdb-ai-service.js`): `mdbBuildPrompt`, `_buildSingleFieldPlainPrompt`, `_recoverRecordFieldsFromRaw`, `_coerceFieldValue`, `mdbTriggerFieldAiAutofill`, `mdbTriggerCellAiAutofill`, `mdbTriggerFormAiAutofill`, `mdbTriggerRecordAutofill`, `mdbRunBatchAutofill`, `mdbCancelBatchAutofill`, `mdbPromptFieldsForAutofill`, `mdbOpenAiProgressPopover` | Existing record + target fields -> validated field JSON | **Already Local AI** | Runs via `SlmService` with JSON + plain-field recovery and cancellable progress popover. |
| AI new-record generation studio & Add-modal AI tab | `mdbOpenAiStudio`, `mdbBuildRecordGenerationPrompt`, `mdbGenerateRecords`, `mdbRunStudioGeneration`, `mdbInsertStudioRecords`, `mdbRenderAddAiTabContent`, `mdbRunAddModalAiGeneration`, `mdbInsertAddModalAiRecords`, `manage-database-ai-prompt.js` (`openAiPromptModal`), `mdb-ai-prefs.js` | Topic/level/count + schema -> array of bank records | **Already Local AI** | Also provides copyable customizable AI prompt template for external tools. |
| Cross-tool batch dispatch | `data-mdb-action`: `batch-send-board`, `batch-send-board-cluster`, `batch-send-lt`, `batch-send-tc`, `set-density` | Selected records -> Board/LT/TC payload | **Keep Deterministic** | Structured handoff payloads. |
| Quick Word List Creator | `quick-word-list-modal.js` (`open-quick-word-list`) | Raw list / topic -> wordbank entries | **Hybrid** | Deterministic list parsing paired with optional local SLM enrichment. |
| Schema & Content Verifiers | `schema-verifier.js`, `schema-verifier-modal.js`; `db-verifier-content.js`, `db-verifier-engine.js`, `db-verifier-store.js`, `db-verifier-modal.js` (`batch-ai-check`) | Bank JSON -> issues & safe fixes | **Hybrid** | Structural checks deterministic; semantic/quality/example AI Check gated by `aiDocumentWordbank`. |
| Lexical Graph, Word Root Merge & Smart List Merge | `lexical-graph-modal.js`, `word-root-merge.js`, `list-merge-analyzer.js`, `list-merge-modal.js` | Wordbanks -> graph/conflict/merge plan | **Hybrid** | Exact relation/symmetry/root rules deterministic. *SLM add-on:* suggest near-synonym pairs, missing antonyms, or semantic duplicate flags during list merge. |
| Books / EPUB creator, writer & Distant Reading | `books-manager.js`, `epub-chapter-creator.js`, `epub-writer.js`, `distant-reading-modal.js` | Chapters/EPUB -> `.epub` + stats | **Hybrid** | Archive creation & stylistics deterministic. *SLM add-on:* generate chapter summaries, reading comprehension questions, and chapter glossaries. |
| Standalone playable HTML game exporter | `standalone-game-builder.js`, `standalone-game-catalog.js`, `standalone-game-css.js`, `standalone-game-i18n.js`, `standalone-game-modal.js`, `standalone-game-runtime.js` | Selected bank -> offline single-file HTML | **Keep Deterministic** | Template compilation & runtime bundling. |

---

#### 2.2.5 File Manager (`pages/file-manager.html`)
- **Files:** inline script in `pages/file-manager.html`, `js/file-manager/browse-sidebar.js`, `js/file-manager/health-check.js`
- **Tabs (`switchFmTab`):** `recent`, `browse`, `tags`, `dossiers`, `archive`, `health`.
- **Dev Gates:** None.
- **IPC / `Desktop.*`:** `archiveTimeData`, `copyByPath`, `createDirectoryByPath`, `deleteArchive`, `deleteByPath/File`, `duplicateByPath`, `inspectArchive`, `inspectBoardArchive`, `listArchives`, `listByPath`, `moveByPath`, `openNative/Tool`, `readByPath/Text`, `renameByPath`, `restoreArchive`, `saveJson/Text`, `showInFolder`, `statByPath`; `electronApi.{listByPath,readFile}`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Recent tab & content search | `rfRunContentSearch`, `rfViewMode`, `startInlineRename`, `confirmRename`, `fmCtxRecent` | Session/doc index -> list | **Keep Deterministic** | Deduplicated file metadata and search. |
| Browse tab (tree, inspector, move/copy/paste, conflicts) | `fmRenderBrowseSidebar`, `fmRenderInspector`, `renderBreadcrumb`, `fmNavigateUp`, `startFolderRename`, `deleteFolderConfirm`, `fmDeleteSelectedItems`, `fmOpenDestinationPicker`, `fmRunTransfer`, `fmMoveCopyViaPicker`, `fmPasteClipboard`, `fmPromptConflict`, `fmCtxBrowse`, `fmCtxFolder` | Paths -> filesystem mutations | **Keep Deterministic** | Safe file operations with conflict dialogs. |
| Tags tab | `switchToTagsTab`, `loadTagsTab`, `fmSelectTag`, `renderFmTaggedItems` | Tag index -> cross-tool items | **Keep Deterministic** | Exact tag graph lookup. |
| Student Dossiers tab | `initDossiersTabControls`, `loadDossiersTab`, `renderDossiersList`, `buildDossierCard` | Student UUIDs + scores -> cards | **Hybrid** | Aggregation deterministic. *SLM add-on:* generate a brief read-only narrative synthesis of a student's dossier across tools (never auto-saved without teacher review). |
| Archive tab & archiving wizard | `loadArchivesTab`, `openArchiveInspectModal`, `openArchiveRestoreModal`, `executeArchiveRestore`, `deleteArchivePrompt`, `openArchivingWizard`, `onWizardScopeChange`, `executeArchivingWizard` | Date/scope -> zip archive | **Keep Deterministic** | Exact archive packing and restoration. |
| Data Health Check & repair | `runFmDataHealthCheck`, `_applyRelink`, `_applyUnlink`, `_removePlannerEntry` | Cross-tool refs -> broken link report | **Keep Deterministic** | Deterministic referential integrity audit. |

---

#### 2.2.6 Dictionary (`pages/dictionary.html`)
- **Files:** `js/shared/dictionary.js`, `js/main/dictionary-service.js` (+ `js/workers/dictionary-worker.js`)
- **Dev Gates:** None.
- **IPC / `electronApi.*`:** `dictionaryListBanks`, `dictionarySetBanks`, `dictionarySearch`; `Desktop.openTool`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Tiered offline search (`word`, `forms`, `syn`, `all`) & bank manager | `scheduleSearch`, `runSearch`, `searchFor`, `handleExternalQuery`, `loadBanks`, `syncBanks`, `toggleBanksPopover`, `setAllBanks`, `buildBankRows`, `updateBanksCount`, `readOffSet`, `writeOffSet` | Query + scope + bank IDs -> ranked entries | **Keep Deterministic** | Sub-millisecond worker-thread index search (`createDictionaryService`). |
| Results, suggestions & clickable detail links | `renderResults`, `renderSuggestions`, `selectResult`, `renderChipLinks`, `renderDetail` | Entry JSON -> detail pane | **Hybrid** | Lookup stays deterministic. *SLM add-on:* "Explain usage / nuance" and "Give 3 level-adapted example sentences" buttons for the selected word (`{ word, definition, cefrLevel } -> explanation`). |

---

### 2.3 Planning, Authoring & Curriculum Design

#### 2.3.1 Planner (`pages/planner.html`)
- **Files:** `js/pages/planner.js`, `planner-bootstrap.js`, `planner-events.js`, `js/planner/planner-ics.js`
- **Dev Gates:** None.
- **BroadcastChannel:** `'cmt-gradesheet-nav'`.
- **IPC / `Desktop.*`:** `saveBoardArchive`, `inspectBoardArchive`, `updateBoardArchiveMeta`, `reloadPlannerReminders`, `fetchUrl`, `openTool`, `openNative`, `printPdf`, `pickFolder`, `notifyDataChanged`/`onDataChanged`, plus standard file I/O.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Multi-view calendar (`list`, `day`, `week`, `month`, `year`), filters & display layers | `#entry-search-input`, class/type filter chips, Display popover, collapsible toolbar | `PLANNER_ENTRIES_BY_CLASS` -> calendar UI | **Keep Deterministic** | Fast exact rendering and filtering. |
| Terms, classes/slots, holidays & custom fields setup | `semModal`, `classModal`, `fieldsModal`, `PLANNER_CONFIG` | Setup JSON -> `planner-config.js` | **Keep Deterministic** | Shared schedule boundaries. |
| Entry CRUD, recurrence & batch actions | `entryModal`, `recurScopeModal`, `batchActionModal` (delete, shift dates, change class/type, apply/unlink lesson plan or `.cstz` Board, duplicate) | Entry records -> updated schedule | **Keep Deterministic** | Exact dates, recurrence rules, and cross-tool links. |
| Board `.cstz` & Lesson Plan linking + to-dos/reminders | `boardLinkModal`, `lpLinkModal`, `window.TODOS`, `reloadPlannerReminders` | UUID links -> persistent bindings | **Keep Deterministic** | Referential integrity and timer alerts. |
| ICS import & live calendar subscriptions | `parseIcsFile`, `buildIcsCalendar`, `icsExpandRRule`, `icsDateParse`, `icsExDateParse`, `icsTzToUtc`, `icsImportModal`, `subscriptionsModal`, `PLANNER_SUBSCRIPTION_CACHE` | `.ics` / feed URL -> calendar events | **Keep Deterministic** | RFC 5545 parsing and recurrence expansion. |
| Exports (`.ics`, `.html`, `.csv`, `.pdf`, `.docx`) | `exportModal`, `pdfExportModal` (date/class/type filters, fit-one-page, per-class tables) | Filtered entries -> document | **Keep Deterministic** | Exact print/export layout. |
| Weekly prep brief & catch-up advisor *(proposed)* | Future button in toolbar | Week entries JSON + unlinked slots + due to-dos -> brief | **Good Candidate** | *SLM Spec:* Output `{ highlights[], missingPrep[], testWarnings[], suggestedActions[] }` to spot tests without linked Grade Sheet slots or lessons without plans. |

---

#### 2.3.2 Lesson Creator (`pages/lesson-creator.html`)
- **Files:** `js/pages/lesson-creator.js`, `lesson-creator-events.js`, `lesson-creator-ai.js`, `js/shared/lesson-creator-service.js`
- **Dev Gates:** `aiLessonCreator` (`#btnLcAiGenerateMenu`, `#btnLcAiGenerateBar`, `#btnLcAiPhaseBar`, per-phase `ai-fill-phase`).
- **BroadcastChannels:** `'cms-lesson-runner'`, `'cmt_data_sync'`, `'cmt-competences'`, `'cmt-lesson-plan-live'`, `'cmt-phases'`.
- **IPC / `Desktop.*`:** `getPdfExportSettings`, `printPdf`, `openHtml`, `openNative`, `openTool`, `showItemInFolder`, `notifyDataChanged`/`onDataChanged`, standard file I/O.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| AI full lesson & single-phase drafting `[Dev Gate: aiLessonCreator]` | `lcOpenAiGenerator(initialMode, opts)` via `AiGeneratorModal.open({ toolId: 'lesson-creator' })` | Context (`subjectId`, `yearLevel`, `unitTopic`, `bigIdea`, `learningObjectives`, `competences`, `existingPhases`, optional `sourceText` up to 1200–1400 chars) -> JSON | **Already Local AI** | Modes: `'full'` (2–8 phases, 10–240 min; 700/1400 tokens) and `'block'` (single phase, 5–120 min; 320/650 tokens). Supports `depth: 'structure' \| 'full'`, EN/FR/DE/IT. Normalizes `activityTypeId` & `interactionTypeId` against `LessonCreatorService` defaults. |
| Plan CRUD, Unit Sequences & Templates | `openPlanModal`, `sequenceModal`, `templateModal` | Lesson JSON -> saved files | **Keep Deterministic** | Structured plan storage. |
| Phase editor, outline reorder, teams, alerts & banks | `outlineModal`, `teamModal`, `soundModal`, `splitModal`, `competenceCustomizeModal`, `activityCustomizeModal`, `pillsGuideModal`, `descriptorImportModal` | Phase arrays -> live editor | **Keep Deterministic** | Exact drag-drop order and timing math. |
| Curriculum coverage matrix | `coverageModal` | Lesson descriptors -> coverage counts | **Hybrid** | Counts deterministic. *SLM add-on:* explain coverage gaps and suggest one-sentence objectives for missing descriptors. |
| Live runner, Board mindmap & Planner linking | `boardExportModal`, `phaseMindmapModal`, `plannerLinkModal` | Lesson JSON -> Board `.cstz` / CMS HUD / Planner link | **Keep Deterministic** | Cross-tool live sync and map layout. |
| Exports (Plan, Sequence, Phase: PDF, HTML, XLSX, CSV, JSON, Copy Text) | `exportPlanModal`, `exportDestinationModal`, `exportPreviewModal`, `sequenceExportModal`, `exportPhaseModal`, `copyTextModal` | Plan JSON -> formatted exports | **Keep Deterministic** | Export standards and exact layout. |

---

#### 2.3.3 Test Creator (`pages/test-creator.html`)
- **Files:** `js/pages/test-creator.js`, `test-creator-events.js`, `js/test-creator/{tc-state,tc-exercise-cards,tc-question-builders,tc-banks-and-rubrics,tc-sequences-and-storage,tc-styles-and-preview,tc-ai}.js`, `js/shared/test-creator-service.js`
- **Dev Gates:** `aiTestCreator` (`#btnTcAiGenerateMenu`, `#btnTcAiGenerateTop`, `#btnTcAiExerciseBar`, card button & context menu).
- **BroadcastChannels:** `'cmt_data_sync'`, `'cmt_lang_channel'`, `'cmt-databases'`.
- **IPC / `Desktop.*`:** `exportDocx`, `exportOdt`, `getPdfExportSettings`, `printPdf`, `openHtml`, `openNative`, `openTool`, standard file I/O.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| AI full test & single-exercise drafting `[Dev Gate: aiTestCreator]` | `tcOpenAiGenerator(initialMode, opts)`, `tcOpenAiForExercise(exerciseId)`, `_buildExerciseFromAi`, `_clearExerciseItemsForSkeleton` | Context (`subject`, `scope`, `durationMinutes`, `competences`, `existingExercises`, optional `sourceText` ≤1400 chars) -> JSON | **Already Local AI** | Modes: `'full'` (1–10 exercises, 5–100 target pts; 600/1500 tokens) and `'block'` (1–12 items; 280/950 tokens). Covers all 11 exercise types (`mcq`, `cloze`, `open_question`, `matching`, `transformation`, `translation`, `table_completion`, `odd_one_out`, `reading_comprehension`, `composition`, `picture_description`), EN/FR/DE/IT. |
| File/library, templates, sequences, pull from lesson & bulk add | `templateModal`, `testPickerModal`, `tcSequenceModal`, `tcPullLessonModal`, `bulkAddModal`, `drawerItemModal` | Test/sequence JSON -> workspace | **Keep Deterministic** | Exact storage and lesson import. |
| 11 exercise builders & 6 layout/section blocks | `tc-exercise-cards.js`, `tc-question-builders.js`, `tcCompLayoutModal`, `tcRubricMatrixModal`, `tcScaleLayoutModal`, `universalBlockHtmlModal`, `tcPdfZoomModal`, `headerCustomizerModal` | Structured cards -> test JSON | **Keep Deterministic** | Exact question structures and point sums. |
| Group A/B Variant Matrix & Seating Plan assignment | `variantMatrixModal`, `test-creator-service.js` | Student list + seating plan -> A/B map | **Keep Deterministic** | Fair deterministic variant assignment. |
| Grade Sheet sync, Competence Portfolio & Save to DB | `gradeSheetModal`, `tc-banks-and-rubrics.js` | Test config -> Grade Sheet slot / DB bank | **Keep Deterministic** | Exact criteria weights and UUID links. |
| Exports & styling (PDF, HTML, DOCX, ODT, Markdown/KaTeX, Doc Editor) | `exportModal`, `exportPreviewModal`, `styleCustomisationModal`, `exerciseStyleModal`, `exerciseSettingsModal` | Test JSON -> formatted exam | **Keep Deterministic** | Print-ready exam layout. |
| Distractor & rubric descriptor critique *(proposed)* | Future button in `tcRubricMatrixModal` / card menu | Question + rubric JSON -> critique | **Good Candidate** | *SLM Spec:* Flag ambiguous MCQ distractors, check point-to-effort balance, or suggest B1/B2 wording simplifications without altering scores. |

---

#### 2.3.4 Document Editor (`pages/document-editor.html`)
- **Files:** `js/pages/document-editor.js`, `document-editor-events.js`, `document-editor-ai.js`, `typst-monarch.js`, `js/pages/mailposting-service.js`, 13 modules in `js/document-editor/de-*.js`
- **Dev Gates:** `aiDocumentEditor` (`#btn-de-ai-studio`, `#tb-ai-studio`, `#btn-de-dict-pill-ai`).
- **BroadcastChannels:** `'cmt-ai-studio'` (`insert-to-doc-editor`), `'cmt-de-detach-' + sessionId`.
- **IPC / `Desktop.*`:** `exportDocx`, `exportOdt`, `printPdf`, `getPdfExportSettings`, `checkFileOpen`, `createDirectoryByPath`, `readDiskFile/writeDiskFile/renameDiskFile/statDiskFile`, `readOdtFile`, `pickAndReadFile`, `showInFolder`, `goToLauncher`, `openHtml/Native/Tool`, `resolvePath`, `updateSessionContext`, `electronApi.openHtml`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Contextual AI popover (rewrite, explain, expand, transform) `[Dev Gate: aiDocumentEditor]` | `document-editor-ai.js` (`deAiOpenPopover`, `deAiClosePopover`, `deAiAskQuestion`) over `AiStudioPopover` (`toolId: 'document-editor'`) | Selection (≤3 words as lookup; longer ≤1400 chars) -> Markdown/Typst/HTML | **Already Local AI** | Actions: **Replace** (`replaceSelection`) or **Insert** (`insertAnswer`). Also accepts `insert-to-doc-editor` broadcasts from AI Studio. |
| Document-to-Wordbank wizard `[Dev Gate: aiDocumentWordbank]` | `js/shared/document-wordbank-*.js` | Document text + theme -> scored candidates | **Already Local AI** | Deterministic extraction + batched SLM relevance scoring. |
| Mailposting batch student reports | `global.MailpostingService` (`mp-connect-modal`, `mp-field-picker-modal`, `mp-export-modal`, `de-mini-db.js`) | Template + roster/merge fields -> per-student docs | **Hybrid** | Merging/rendering stays deterministic. *SLM add-on:* optional `{{ai.comment}}` merge token drafting a 2-sentence individualized note from that student's numeric row (teacher previews before batch export). |
| File management, merge/split, master docs, history & external assets | `file-modal`, `de-recent-docs-modal`, `save-modal`, `history-modal`, `de-merge-modal`, `de-split-modal`, `de-master-doc-modal`, `de-external-assets-modal` | `.typ`/`.md`/`.html` -> disk ops | **Keep Deterministic** | Exact file versioning and assembly. |
| Editor tools (tables, snippets, CSS helper, code formatter, dictionary, Read Aloud) | `syntax-help-modal`, `css-helper-modal`, `settings-modal`, `de-code-formatter.js`, `de-books-and-media.js`, `tts-service.js` | Source text -> formatted code / WAV | **Hybrid** | Formatter & editor UI deterministic; Read Aloud uses **Already Local AI** (Piper TTS). |
| Preview detach & exports (PDF, DOCX, ODT, Audio WAV, Mindmap to Board) | `de-detach.js`, `de-files-and-exports.js`, `pdf-export-modal`, `de-mindmap-modal` | Source -> PDF/DOCX/ODT/WAV/Board | **Keep Deterministic** | Exact Typst/HTML compilation and IPC export. |

---

#### 2.3.5 Reference Builder (`pages/reference-builder.html`)
- **Files:** `js/pages/reference-builder.js`, `reference-builder-events.js`, `js/reference-builder/{rb-store,rb-item-types,rb-terminology,rb-quiz-media,rb-exporter,rb-ai}.js`
- **Dev Gates:** `aiReferenceBuilder` (`ai-generate-manual`, `ai-generate-topic`, `ai-generate-module`, dynamic unit/item AI buttons).
- **IPC / `Desktop.*`:** `exportOdt`, `getPdfExportSettings`, `openTempHtml`, `printPdf`, `listFiles`, `readText`, `saveBlob`, `saveJson`; `electronApi.{deleteByPath,readByPath,saveByPath}`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| AI manual / unit / item drafting `[Dev Gate: aiReferenceBuilder]` | `rbOpenAiGenerator(initialMode, opts)` via `AiGeneratorModal.open({ toolId: 'reference-builder' })` | Context (`subjectName`, `manualTitle`, `subDiscipline`, `existingItems`, optional `sourceText` ≤1400 chars) -> JSON | **Already Local AI** | Supports 9 built-in item types (`definition`, `rule`, `example`, `tip`, `warning`, `procedure`, `table`, `summary`, `custom_block`) **plus** dynamic user-defined custom types via `_formatTypeSchemaHint`. Max tokens: `block` 200/750, `full` 550/1500. EN/FR/DE/IT. |
| Subjects, manuals & units CRUD + custom item types & terminology | `rb-store.js`, `rb-item-types.js` (13 built-in types + `createCustomTypeObj`), `rb-terminology.js` (`applyToDom`) | Manual JSON -> saved library | **Keep Deterministic** | Structured textbook model and schema. |
| Embedded quizzes & media picker | `rb-quiz-media.js` (`createEmptyQuestion`, `pickAndImportMedia`) | Quiz/media refs -> item JSON | **Keep Deterministic** | Exact quiz structure and media copy. |
| Live HTML/PDF preview & exports (HTML, PDF, Markdown, ODT) | `rb-exporter.js` (`compileMarkdown`, `compileHtml`) | Manual JSON -> formatted exports | **Keep Deterministic** | Exact printable & interactive output. |

---

#### 2.3.6 CSS Studio (`pages/css-studio.html`)
- **Files:** `js/pages/css-studio.js`, `css-studio-events.js`, `js/css-studio/{css-studio-parser,css-studio-visual,css-studio-editor,css-studio-inspector,css-studio-samples,css-studio-detach,css-studio-ai}.js`, `js/shared/css-cascade-inspector.js`
- **Dev Gates:** `aiCssStudio` (`#csAiGenBtn`).
- **BroadcastChannel:** `'cmt-cs-detach-' + sessionId`.
- **IPC / `Desktop.*`:** `openTool`, `electronApi.openHtml`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| AI theme generator & CSS rule modifier `[Dev Gate: aiCssStudio]` | `CssStudioAi.{open, close, isOpen}` (`#csAiGenModal`) via `SlmService.generateJson` / `generateText` | Prompt + optional `SAMPLE_SELECTORS` + up to 12 `:root` vars -> sanitized CSS | **Already Local AI** | Modes: `'full'` (full `--exp-*` vars + `@page`, 700 tokens, temp 0.3) and `'modify'` (extra rules, 450 tokens, temp 0.25). Includes 5 presets: **Dyslexia-Friendly**, **Ink-Saver Print**, **Pastel Classroom**, **High Contrast**, **Minimalist Academic**. Auto-forks read-only themes. |
| Theme library (new, fork, save, undo, import/download `.css`, delete) | `css-studio.js`, `#csThemesBtn` | `.css` files -> `user/export-css/` | **Keep Deterministic** | Safe file lifecycle and undo stack. |
| Visual editor & Monaco CSS Code editor | `CssStudioVisual`, `CssStudioEditor`, `CssStudioParser` | Form controls <-> parsed AST/CSS | **Keep Deterministic** | Instant deterministic bidirectional sync. |
| Live multi-app preview, detachable screen & cascade inspector | `CssStudioSamples` (10 layouts: `gradeSheet`, `testCreator`, `lessonCreator`, `participationTracker`, `scheduleMaker`, `classPlan`, `planner`, `documentEditor`, `referenceBuilder`, `administrativeGroups`), `CssStudioDetach`, `CssStudioInspector` | Theme CSS -> rendered previews | **Keep Deterministic** | 60fps preview rendering and exact computed-style inspection. |

---

### 2.4 Live Classroom & Visual Teaching Tools

#### 2.4.1 Board (`pages/board.html`)
- **Files:** 50 modules in `js/board/*.js` + `js/pages/board-overlay.js`
- **Dev Gates:** `aiBoard`, `boardHandwritingOcr`, `phoneRemote`, `studentInputNote` (in `board-db-tools.js`), `aiFeatures` (optional AI cleanup in `board-drawings-ocr.js`).
- **IPC / `Desktop.*`:** `save/read/inspectBoardArchive`, `open/closeDesktopOverlay`, `setOverlayPassthrough`, `startScreenRegionCapture`, `openMirrorWindow`, `mirrorWindowCommand`, `ocrEnsureLang`, `getScreenSources`, `setDisplayCaptureTarget`, `timerCommand`, `quizServerStart/Stop`, `remoteConfigRead/Save`, `printPdf`, `clipboard*`, standard file I/O.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Full-board summary, selection Q&A & node/note insertion `[Dev Gate: aiBoard]` | `Board.ai` (`board-ai.js`): `boardAiCollectFullBoardContext` (≤4500 chars), `boardAiResolveSelection`, `boardAiOpenPopover`, `boardAiSummarizeBoard`, `boardAiAskQuestion`, `_addNoteToBoard`, `_addNodesToBoard` | Groups/nodes/edges/notes -> sticky note or connected nodes | **Already Local AI** | Shares `AiStudioPopover`. |
| Inline word-picker AI generation `[Dev Gate: aiBoard]` | `BoardAiPickers` (`board-ai-pickers.js`): `generateRelatedForPicker`, `generateDefinitionsForPicker`, `generateTransMetaForPicker`, `generateNetworkAll`, `generateNetworkCategory`, `persistToVocabDb` | Word + node context -> synonyms, defs, IPA, etymology, network | **Already Local AI** | Persists accepted entries directly to vocab DB. |
| AI spelling suggestions for unknown words `[Dev Gate: aiBoard]` | `BoardAiSuggestions` (`board-ai-suggestions.js`): `fetchSuggestions`, `applyToNode`, `applyToNote`, `replaceWordAcrossBoard`, `runBatchForUnknownWords` | Unknown token -> corrected candidates | **Already Local AI** | Context menu, note popover, and batch modal. |
| Search hits AI analytical report `[Dev Gate: aiBoard]` | `SearchAiReport` (`search-ai-report.js`): `openReportPanel`, `runReport`, `analyseExcerpt`, `exportReport` | Search hits -> structured report | **Already Local AI** | Per-excerpt analysis + export. |
| Handwriting / drawing OCR `[Dev Gate: boardHandwritingOcr]` | `Board.drawingsOcr` (`board-drawings-ocr.js`): `conDrawingCtxOcr`, `ocrEnsureLang` (`eng`/`fra`/`deu`/`ita`), optional SLM cleanup | Strokes (`auto`/`line`/`word`/`char`/`block`) -> text node | **Already Local AI** | Offline Tesseract.js + optional AI suggestion chips. |
| Voice recording & transcription | `board-recorder.js`, `board-media-tools.js`, `js/shared/speech-transcriber.js`, `fixWebmDurationAndCues` | Mic/screen audio -> trimmed clip + transcript | **Already Local AI** | Local Whisper transcription. |
| Distant Reading & Character Network | `character-network-service.js`, `distant-reading-{collocations,compare,stylistics,themes,ui}.js` | EPUB/text -> KWIC, LIX/MATTR, themes, arcs, network | **Hybrid** | Stylometry & network metrics deterministic; AI summary trigger gated by `aiBoard`. *SLM add-on:* grounded literary Q&A citing specific excerpts. |
| Canvas entities, multi-page, `.cstz` I/O, wizards & templates | `board-state/bootstrap/main/events/shortcuts/units/sort`, `bn-*`, `board-{nodes,notes,groups,shapes,tables,drawings,lines,pages}`, `bp-*`, `board-session-io.js`, `board-wizards.js` (`conOpenImportWizard`, `conOpenExportWizard`), `board-premade-library.js`, `board-wordbank-import.js`, `board-ipa-keyboard.js`, `board-sound-service.js` | Canvas JSON -> `.cstz`, PDF, PNG, WebP, CSV, `.js` | **Keep Deterministic** | 60fps geometry, gestures, and archive safety. |
| Live mirror, overlay capture, remote & learning tabs | `board-mirror.js`, `board-screen-capture.js`, `board-overlay.js`, `board-remote.js` (`phoneRemote`), `board-db-tools.js` (`studentInputNote`), `board-learning-tabs.js`, `board-search-wfa.js` | Real-time DOM deltas / student notes | **Hybrid** | Mirror/remote/capture stay deterministic. *SLM add-on:* cluster & summarize incoming `studentInputNote` sticky notes on the fly. |

---

#### 2.4.2 Class Management (`pages/class-management.html`)
- **Files:** `js/pages/class-management-{1..4}.js`, `class-management-events.js`, `js/class-management/{cm-config-and-rosters,cm-badges-and-scoring,cm-modes-and-shortcuts,cm-audio-and-timers,cm-sounds-and-roles,cm-animations,cm-presentation-and-dock,cm-lt-link}.js`
- **Dev Gates:** `phoneRemote`.
- **IPC / `Desktop.*`:** `cmsPresentationCommand`, `openCmsPresentation`, `openTimerWindow`, `isTimerWindowOpen`, `remoteConfigRead/Save`, `remoteNewToken/PushState/Start/Status/Stop`, `pickAndCopyFiles`, `printHtml`, `openTool`, standard file I/O.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Roster, working modes, sound slots & custom buttons | `cm-config-and-rosters.js`, `cm-sounds-and-roles.js` (`openEditBadgesModal`, `saveBadgeSettings`, `resetBadgeSettings`) | Config JSON -> live HUD | **Keep Deterministic** | Fast live classroom controls. |
| Scoring, badges, absences & Grade Sheet exam sync | `cm-badges-and-scoring.js`, `cm-modes-and-shortcuts.js` (`awardBadge`, `removeBadge`, `cmsSyncStudentAbsenceToGradeSheet`, `cmsSyncExamSessionWithGradeSheet`, `openLinkedGradeSheetForSession`, `logHistory`, `exportHistoryCSV`) | Clicks -> scores, logs, Grade Sheet absences | **Keep Deterministic** | Exact live scoring and attendance integrity. |
| Procedural Web Audio SFX, timers & flash animations | `cm-audio-and-timers.js`, `cm-animations.js` | Trigger -> sound/timer/flash | **Keep Deterministic** | Zero-latency live feedback. |
| Detached presenter display, freeze/pin & LT link | `cm-presentation-and-dock.js` (`openCmsPresentation`, `cmsPresentation*`), `cm-lt-link.js` (`broadcastSessionInfo`) | State -> second screen / LT | **Keep Deterministic** | Real-time classroom projection. |
| End-of-session log summary *(proposed)* | Future button in session history modal | `logHistory` CSV/JSON -> brief recap | **Good Candidate** | *SLM Spec:* Summarize notable badges, absences, and comments into a 3-bullet post-lesson log for Planner/Participation Tracker. |

---

#### 2.4.3 Class Plan (`pages/class-plan.html`)
- **Files:** inline JS in `pages/class-plan.html` + shared roster/export services.
- **Dev Gates:** None.
- **IPC / `Desktop.*`:** `exportDocx`, `printHtml`, `printPdf`, `readJson`, `readText`, `saveText`, `onDataChanged`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Group/half-group selection & planner slot linking | `onGroupChange`, `onHalfChange`, `deleteOrphanedGroup`, `cpGetGroupPlannerSlots`, `cpPopulatePlannerSlots` | Roster/planner -> seat pool | **Keep Deterministic** | Exact student membership. |
| Layouts (Grid, U-Shape, Pods), drag-drop & random assign | `renderGridLayout`, `renderUShapeLayout`, `renderPodsLayout`, `buildStudentChips`, `wireDropTarget`, `assignSeat`, `randomAssign` | Layout JSON -> seat grid | **Hybrid** | Drag-drop and layout math deterministic. *SLM add-on:* constraint-based seating assistant parsing teacher rules ("separate A & B, put C front row, pair strong/weak") into a proposed assignment JSON verified by deterministic solver. |
| Saved room layouts, schedule slots, CRUD & exports | `loadSavedLayout`, `deleteSavedLayout`, `renderScheduleSlots`, `collectSchedule`, `schedAutoSave`, `manualSave`, `exportCsv`, `exportXlsx`, `exportDocx`, `browserPrint`, `buildPrintHtml`, `startCpTutorial` | Plan JSON -> CSV/XLSX/DOCX/PDF | **Keep Deterministic** | Exact persistence and print output. |

---

#### 2.4.4 Learning Tools / Games (`pages/learning-tools.html`)
- **Files:** `js/pages/learning-tools.js`, `learning-tools-events.js`, 21 modules in `js/learning-tools/`
- **Dev Gates:** `phoneRemote`, `multiplayerHost` (in `lt-team-and-quiz.js`).
- **IPC / `Desktop.*`:** `hasSecondDisplay`, `learningToolsPresentationCommand`, `quizSaveResult`, `quizServerStart/Stop`, `remoteConfigRead/Save`, `openTool`, standard file I/O.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| AI game & content generator (15 specs) | `LtAiStudio` (`open`, `close`, `setTab`, `generate`, `stop`, `toggleItemSelection`, `selectAll`), `LtAiGameSpecs.SPECS` (`scramble`, `hangman`, `wordsearch`, `flip`, `match`, `clue`, `sentence`, `ipa`, `synonym`, `describe`, `gap`, `error`, `order`, `dictation`, `missing`), `LtAiGames` (`scanMissingElements`, `dedupe`, `applyGeneratedItems`, `saveGeneratedItems`) | Topic/vocab bank -> deduplicated game items | **Already Local AI** | Supports Play-First temporary pool injection or saving directly to bank files. |
| 14+ interactive game engines (vocab, grammar, listening, describe) | `lt-core-and-vocab.js`, `lt-describe-game.js`, `lt-grammar-dictation-synonyms.js`, `lt-sentence-and-matching.js`, `lt-game-rules.js`, `lt-scoring-settings.js`, `lt-database-tools.js` | Bank items -> live game state | **Keep Deterministic** | Fair, deterministic scoring & rules. |
| RPG Moderator mode (`werewolf-section`) | `lt-rpg-data.js`, `lt-rpg-editor.js`, `lt-rpg-effects.js`, `lt-rpg-play.js` | Roles/phases -> live moderated game | **Hybrid** | Rules/turns/effects deterministic. *SLM add-on:* generate custom themed night/day narration lines and scenario prompts in the editor. |
| Team mode, stats, multiplayer quiz host, dock & CM/remote links | `lt-team-and-quiz.js` (`multiplayerHost`), `lt-team-stats.js`, `lt-control-dock.js`, `lt-cm-link.js`, `lt-remote.js` (`phoneRemote`) | Player answers -> scores & WebSocket broadcast | **Keep Deterministic** | Real-time multiplayer state and stats. |

---

#### 2.4.5 Media Studio (`pages/media-converter.html`)
- **Files:** `js/pages/media-converter.js`, `js/media-studio/{audio-recorder,video-recorder,studio-wizard}.js`, `js/shared/{media-converter-service,media-audio-encoder}.js`
- **Dev Gates:** None.
- **IPC / `Desktop.*`:** `getAppWindows`, `getPathForFile`, `getScreenSources`, `mediaCancel`, `mediaCheckEngine`, `mediaConvert`, `mediaDownloadEngine`, `mediaEditorRender`, `mediaSelectInputFiles`, `mediaSelectOutputFolder`, `onMediaEngineDownloadProgress`, `onMediaProgress`, `pickFolder`, `setDisplayCaptureTarget`, standard file I/O.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Batch converter (presets, WaveSurfer trim, FFmpeg progress) | `addFilesToQueue`, `applyPreset`, `syncFormatOptions`, `checkEngine`, `showDownloadEngineModal`, `setupWaveSurfer`, `syncVideoFromWS`, `convertAll`, `convertItem` | Media queue -> converted files | **Keep Deterministic** | Native FFmpeg / WebCodecs transcoding. |
| Multi-clip Timeline Video Editor | `addClipToTimeline`, `moveTimelineClip`, `removeTimelineClip`, `splitClipAtPlayhead`, `setupMovieMakerShortcuts`, `openSaveMovieModal`, `executeSaveMovie` | Timeline clips -> rendered video | **Keep Deterministic** | Exact clip timing and rendering. |
| Audio Recorder & Window Video Recorder + Startup Wizard | `audio-recorder.js` (meter/waveform/pause), `video-recorder.js` (`refreshSources`, `refreshMicDevices`, keepalive), `studio-wizard.js` | Mic/screen stream -> audio/video file | **Hybrid** | Recording stays deterministic. *SLM/Whisper add-on:* one-click "Generate Transcript / `.srt` Subtitles" button using existing local Whisper worker (`speech-worker.js`). |

---

### 2.5 Assessment, Tracking & Administration

#### 2.5.1 Grade Sheet (`pages/grade-sheet.html`)
- **Files:** `js/pages/grade-sheet.js`, 15 modules in `js/grade-sheet/gs-*.js`
- **Screens / Tabs:** `screen-classes`, `screen-summary`, `screen-test`, `screen-compare`; Ref/Settings tabs (`summary-settings`, `grading-defaults`, `criteria`, `scales`, `chips`); Test Options tabs (`info`, `coeff`, `grading`, `criteria`, `chips`, `preview`).
- **Dev Gates:** `aiGradeSheet` (`#gs-ai-nav-marker`, `#btn-class-ai-report`, `#btn-test-ai-report`, `#btn-compare-ai-report`).
- **IPC / `Desktop.*`:** `readText`, `saveText`, `readJson`, `saveBlob`, `listFiles`, `openTool`, `printPdf`, `exportPdfFromHtml`, `captureHtmlImage`, `clipboardWriteImage`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| AI narrative reports (test / class summary / compare) `[Dev Gate: aiGradeSheet]` | `gs-ai-report.js`: `openTestAiReportModal`, `openClassSummaryAiReportModal`, `openCompareAiReportModal`, `collectTestAiReportPayload`, `collectClassSummaryAiReportPayload`, `saveAiReportToTest` | **Aggregate-only JSON** (no student names: mean, median, Q1/Q3/IQR, min/max, pass rate, distribution, criteria stats, top chips) -> Markdown report | **Already Local AI** | Focus pills per mode (`performance`/`criteria`/`observations`/`recommendations`, etc.) + custom grounded Q&A. Streams via `SlmService` (750 tokens, temp 0.35), deterministic 4-language fallback, saves to `config.aiReport`, exports `.md`/`.html`/`.pdf`. |
| Calculations, rounding, formulas & grading scales | `gs-calculations.js`, `gs-state.js`: `evaluateGradingEquation`, `evaluatePass4Formula`, `applyPointsRoundingToThresholds`, `getThresholds`, `getScaleModel`, `gradeFromRatio`, `getNextGradeDelta`, `recalcStudentGradeFromCriteria`, `recalcAllStudentGradesForTest`, `computeAnchoredThresholds`, `syncParticipationGradingScale` | Scores + weights -> exact grades | **Keep Deterministic** | Numeric precision is legally and pedagogically mandatory. |
| Criteria banks, scoring decisions & competence picker | `gs-banks-and-ref.js`, `gs-competence-picker.js`: `loadLessonCompetences`, `normalizeScoringDecisionRule`, `saveScoringDecisionsToBank`, `openCriterionDecisionsPopover`, `openCompetencePicker`, `gsOpenCompetencePortfolio` | Criteria rules -> test rubric | **Keep Deterministic** | Exact point deduction/bonus logic and links. |
| Student grading modal, observation chips & copy/clear | `gs-student-modal.js`, `gs-observations.js`, `gs-student-copy.js`: `openStudentModal`, `openQuickAddChipPopup`, `openChipCommentPopup`, `buildChecklistElement`, `autoSaveStudentModal`, `copyStudentTestEntry` | Chips/shorthand notes -> student record | **Good Candidate** | *SLM Spec:* Optional "Polish Comment" button turning shorthand chips/notes into constructive parent-friendly feedback without changing numeric scores. |
| All-tests stats, correction timeline & class comparison | `gs-timeline-compare.js`: `computeAllTestsCorrectionStats`, `drawCorrectionTimeline`, `exportCorrectionTimelinePng/Svg`, `openCompareClassesScreen`, `exportComparePdf/Html/Xlsx/Ods`, `getCompareAiSnapshot` | Historical grades -> charts/exports | **Hybrid** | Stats/charts deterministic; narrative synthesis already handled by `openCompareAiReportModal`. |
| Exports, custom report templates & picture copy | `gs-exports-reports.js`, `gs-report-templates.js`, `gs-picture-export.js`: `openGsPdfExportModal`, `printTestResults`, `buildSemesterReportHtml`, `copyCurrentReportAsPicture`, `copySemesterAsPicture`, `copyActiveTestAsPicture`, `copyCompareAsPicture` | Report data -> PDF/HTML/DOCX/PNG | **Keep Deterministic** | Exact layout and clipboard image capture. |

---

#### 2.5.2 Competence Portfolio (`pages/competence-portfolio.html`)
- **Files:** inline JS in `pages/competence-portfolio.html`, `js/shared/competence-aggregator-service.js`
- **Dev Gates:** None.
- **IPC / `Desktop.*`:** `onDataChanged`, `openTool`, `saveFile`, `listFiles`, `readText`, `readByPath`, `listByPath`, `readBoardArchive`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Cross-tool competence aggregator | `loadAllCompetences`, `compileGroupCompetencePortfolio`, `getGroupMetadata`, `applyClassPrefilters`, `matchSubject`, `matchYearLevel` | Reads `planner`, `lessons`, `mindmaps/*.cstz`, `grades/*` -> coverage matrix | **Keep Deterministic** | Exact cross-tool descriptor counting. |
| Accordion / Timeline / Table views, multi-filters & jumps | `cpSwitchView`, `cpPopulateFilterDropdowns`, `cpApplyFilters`, `cpOpenDetailModal`, `cpOpenCompLinksModal`, `cpJumpToGradeSheet`, `cpJumpToLessonCreator`, `cpJumpToBoard`, `cpJumpToPlanner`, `cpExportCsv`, `cpPrintReport` | Matrix -> views / CSV / print | **Hybrid** | UI/exports deterministic. *SLM add-on:* **Gap & Next-Steps Brief** summarizing under-covered descriptors and proposing 2–3 concrete lesson ideas (`{ coverageMatrix[] } -> { gaps[], suggestions[] }`). |

---

#### 2.5.3 Participation Tracker (`pages/participation-tracker.html`)
- **Files:** `js/pages/participation-tracker.js`, `participation-tracker-events.js`, 13 modules in `js/participation-tracker/pt-*.js`
- **Dev Gates:** `aiParticipationTracker` (`#pt-ai-nav-marker`, `#ptAiReportBtn`).
- **IPC / `Desktop.*`:** `readText`, `saveText`, `readJson`, `saveJson`, `saveFile`, `listByPath`, `readByPath`, `deleteByPath`, `printPdf`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| AI participation report (group / student) `[Dev Gate: aiParticipationTracker]` | `pt-ai-report.js`: `collectPtAiReportPayload`, `buildPtFallbackBulletReport` | Group (aggregate-only, no names) or selected student stats -> Markdown report | **Already Local AI** | Focus pills: `engagement`, `equity`, `badges`, `recommendations` + custom Q&A. Streams via `SlmService` (750 tokens, temp 0.35), 4-language fallback, exports `.md`/`.html`/`.pdf`. *(Gap vs. Grade Sheet: no save-to-session persistence yet.)* |
| Filtering, search, view modes & student stepping | `pt-filters-and-overview.js`, `pt-student-nav.js`, `pt-state.js` (`toggleShowArchived`, `selectHalfGroup`, `applyDatePreset`, `performStudentSearch`, `setPtViewMode`, `stepStudent`) | Logs + filters -> filtered view | **Keep Deterministic** | Fast exact filtering. |
| Analytics charts, exam impact & Planner timeline match | `pt-analytics-charts.js`, `pt-charts-and-timeline.js` (`buildClassTimelinePoints`, `computeExamImpact`, `renderExamImpactStrip`, `renderChart`, `getPlannerEntriesForClassAndDate`) | Session logs + Planner -> SVG charts | **Keep Deterministic** | Exact statistical series. |
| Session manager, tag rules, grading rules & presets | `pt-tables-and-modals.js`, `pt-session-manager.js`, `pt-tag-rules.js`, `pt-rules-and-grading.js` (`openRulesWizard`, `saveRulesConfig`, `pt-rules.js`, `pt-presets.js`, `participation-grading.js`) | Rules + tags -> provisional grades | **Keep Deterministic** | Must match Grade Sheet calculations exactly. |
| Group comparison, phase rollover, reset & exports | `pt-compare.js`, `pt-phase-rollover.js` (`executePhaseRollover`), `pt-exports.js` (`openPtExportModal`, `openPtPdfExportModal`, SVG bar/line charts) | Logs -> comparison / archive / CSV/XLSX/PDF | **Keep Deterministic** | Destructive rollover & exact report exports. |

---

#### 2.5.4 Schedule Maker (`pages/schedule-maker.html`)
- **Files:** inline JS in `pages/schedule-maker.html`, `js/pages/schedule-maker-events.js`, `js/schedule-maker/{links,multi-schedule,sort-utils}.js`
- **Dev Gates:** None.
- **IPC / `Desktop.*`:** `readText`, `saveText`, `listByPath`, `readByPath`, `statByPath`, `printPdf`, `exportDocx`, `openNative`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Roster load, config, ordering, groups & SEN toggles | `loadGroups`, `applyConfig`, `quickSortOrder`, `sortScheduleItems`, `reshuffleWithinGroups`, `openGroupModal`, `smCalculateAutoDistribution`, `confirmAutoGenerateGroups`, `addBreak`, `toggleSen`, `toggleIncluded` | Roster + timings -> ordered slots | **Hybrid** | Exact timing math deterministic. *SLM add-on:* **Conflict / Swap Advisor** accepting plain-language constraints ("Student X is absent morning, move to afternoon; keep SEN extra prep time") and proposing minimal swaps validated by `computeSchedule()`. |
| Multi-session scheduling & even splitting | `toggleMultiMode`, `addMultiSession`, `removeMultiSession`, `splitAllEvenly`, `insertEvenBreaks`, `moveItemBetweenSessions`, `renderSessionsPanel` | Sessions -> split schedules | **Keep Deterministic** | Exact slot counts and breaks. |
| Timing computation, preview & persistence (`schedules/*.js`) | `computeScheduleForItems`, `computeSchedule`, `renderScheduleTable`, `openSmPreviewModal`, `saveSchedule`, `duplicateSchedule`, `openLoadModal` | Schedule JSON -> table/file | **Keep Deterministic** | Clock-exact exam schedules. |
| Cross-tool links & exports (PDF, CSV, XLSX, ODS, DOCX, HTML) | `links.js` (`openPlannerLinkModal`, `syncLinkedPlannerEntriesGsLink`, `openGradeSheetLinkModal`, `openInGradeSheet`, `openInPlanner`, `openInOralMarking`), `exportPdf/Csv/Xlsx/Docx/Html` | Schedule JSON -> exports & links | **Keep Deterministic** | Referential links and exact export layout. |

---

#### 2.5.5 Oral Marking (`pages/oral-marking.html`)
- **Files:** inline JS in `pages/oral-marking.html` + shared modules.
- **Dev Gates:** None.
- **BroadcastChannels:** `'oral-marking'`, `'cmt-oral-marking-nav'`.
- **IPC / `Desktop.*`:** `readText`, `saveText`, `listFiles`, `listByPath`, `readByPath`, `isOralPresenterOpen`, `oralPresenterCommand`, `openOralPresenter`, `openTool`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Setup, criteria templates & linked Grade Sheet criteria | `loadCoreData`, `renderCriteriaPicker`, `saveTemplate`, `loadLinkedGradeCriteria`, `openOmLinksModal` | Criteria banks -> marking rubric | **Keep Deterministic** | Exact criteria definitions. |
| Schedule import & phase timer engine | `openScheduleModal`, `loadScheduleFile`, `applySchedule`, `computeScheduleTimes`, `startStudentPrep`, `startExam`, `finishCurrentExam`, `skipStudent`, `advanceToNext`, `togglePause`, `tick`, `handlePhaseEnd` | Schedule `.js` -> live countdown | **Keep Deterministic** | Strict exam timing fairness. |
| Live criteria scoring, comment chips & Grade Sheet save | `setCritScore`, `setOverallGrade`, `computeAverage`, `snapToStep`, `buildCritChips`, `refreshComment`, `getDescriptorForGrade`, `persistSession`, `saveGrades`, `openInGradeSheet` | Scores + chips -> `grades/<classId>/<test>.js` | **Good Candidate** | **High-leverage delegation:** Add optional local Whisper audio capture during exam -> pipe transcript + rubric criteria to local SLM -> draft criteria-aligned strengths, errors, and next-step comments (`{ transcript, criteria[] } -> { criterionComments{}, overallDraft }`). Teacher edits/approves before saving; numeric scores stay manual. |
| Second-screen Presenter mode | `initPresenter`, `updatePresenterDisplay`, `broadcastState`, `togglePresenter` | Active state -> presenter window | **Keep Deterministic** | Low-latency classroom display. |

---

#### 2.5.6 Administrative Groups (`pages/administrative-groups.html`)
- **Files:** `js/pages/admin-groups-defaults.js`, `administrative-groups-events.js`, `admin-reports.js`, `js/shared/administrative-groups.js`
- **Dev Gates:** None.
- **IPC / `Desktop.*`:** `readText`, `saveText`, `readJson`, `saveJson`, `saveFile`, `openTool`, `printPdf`, `getPdfExportSettings`.

| Function / Workflow | Key Entry Points & Symbols | I/O Types | Tier | Local AI Delegation Spec / Rationale |
|---|---|---|---|---|
| Data model, roster merge, tabs, periods & filters | `ADMIN_GROUPS_DEFAULTS`, `loadAllData`, `mergeStudentData`, `autoSave`, `populateGroupSelector`, `populatePeriodSelector`, `renderPeriodChips`, `renderTable` | `administrative-groups.json` -> table | **Keep Deterministic** | Accurate student/medical/SEN tracking. |
| Discipline points, infractions & automated sanction rules | `syncInfractionsFromColumns`, `calculateDisciplinePoints`, `isTierApplicableToPeriod`, `getStudentSanctionDecision`, `resolveStudentSanctionDisplay`, `determineSanctionTier`, `renderStudentSanctionBanner` | Infraction counts + rules -> sanction tier | **Keep Deterministic** | Rule-based fairness and auditability; never delegate sanction decisions to AI. |
| Student action timeline & attachments | `getStudentActions`, `renderStudentActionsTimeline`, `getStudentAttachments`, `renderPeriodAttachmentsModalContent` | Incident/action logs -> timeline | **Keep Deterministic** | Exact chronological record. |
| Reports & multi-format exports (`admin-reports.js`) | `AdminReports.{buildWholeClassReport, buildStudentDossierReport, buildMultiStudentComparisonReport, buildFullStandaloneHtmlReport, exportToXlsxWorkbook}`, SVG charts (`barChart`, `trendChart`, `donutChart`, `stackedBarChart`), `openReportPreview`, `exportHtmlToPdf/Xlsx/Csv/Html/Docx` | Structured records -> report | **Hybrid** | Charts, stats, and exports stay deterministic. *SLM add-on:* **Neutral Incident Narrative Draft** turning structured action/infraction rows into a factual, non-judgmental parent/admin summary (teacher edits before export; optionally anonymized locally). |
| Bulk import & settings (columns, periods, infractions, sanctions) | `recomputeAdminImportMapping`, `openImportConfirmModal`, `renderSettingsTabs`, `renderSettingsColumns`, `renderSettingsPeriods`, `renderSettingsInfractions`, `renderSettingsSanctions` | Settings/CSV -> config | **Keep Deterministic** | Configurable rules engine. |

---

## 3. Student, Remote, Companion & Utility Views — Deep Reference

> All 11 views verified directly against their HTML/JS files. None of these pages carry `[data-dev-feature]` gates inside their own HTML (gating happens on the host/launcher side).

### 3.1 `pages/quiz-player.html` — Multiplayer Quiz Student Client
- **Controls:** Class / Half (`""`, `1`, `2`) / Student pickers, editable name input, Connect/Disconnect, live Question, 4-color Answer buttons, round result feedback (pts delta, elapsed time, speed rank), Leaderboard (top 10), auto-connect on load. URL params: `class`, `half`, `name`/`student`.
- **Key Functions:** `normalizeClassGroups`, `loadClassGroupsData`, `fillClassPicker`, `fillStudentPicker`, `sendNameUpdate`, `wsUrl`, `connect`, `disconnect`, `submitAnswer`, `renderQuestion`, `renderLeaderboard`.
- **IPC / WS:** `Desktop.{isElectron, readText('user','class-groups.js')}`; WS `ws(s)://<host>/quiz-ws` (`hello`, `player_answer` <-> `welcome`, `question`, `answer_ack`, `reveal`, `final_results`, `class_groups`, `presence`, `status`, `error`).
- **Tier:** **Keep Deterministic** — Real-time quiz delivery and scoring integrity.

### 3.2 `pages/remote.html` + `js/remote/remote-core.js` — Multi-App Classroom Remote
- **Controls:** Auth overlay (6-char code + Wi-Fi hint), reconnect banner, connection bar (`Auto: ON/OFF` follow-focus, `?` guide), window tab switcher (`Class`, `Board`, `Games`), 3-card first-run phone tour (LS `cmt-remote-phone-tour-v1`). URL param: `t` (token).
- **Exports & Plugins:** `window.RemoteCore = { registerView }` (`connect`, `scheduleReconnect`, `sendAction`, `renderAppTabs`, `renderActiveView`, `handleMsg`, `showPhoneTour`); views in `js/remote/views/{remote-cms,remote-board,remote-learning-tools}.js` (random pick, score, badge add/remove, absent, group, sound, board page/zoom/mirror/curtain/quick_note/quick_photo/focus, quiz controls, flashcard flip).
- **WS:** `ws(s)://<host>/cms-ws` (`auth`, `action`, `select_window` <-> `auth_ok`, `auth_fail`, `windows`, `state`, `ping_test`, `ack`, `error`).
- **Tier:** **Keep Deterministic** — Low-latency command relay.

### 3.3 `pages/student-note-player.html` — Live Student Note Submission Client
- **Controls:** Class / Half / Name dropdown (text input fallback when roster empty), editable Server URL, note `<textarea>` (maxlength 600, `Ctrl/Cmd+Enter`), Connect/Send/Disconnect, auto-connect when `note` param is present. URL params: `note`, `class`, `half`.
- **Key Functions:** `_switchNameMode`, `wsUrlFromServerInput`, `normalizeClassGroups`, `fillClasses`, `refillNames`, `connect`, `disconnect`, `sendNote`, `sendNameUpdate`.
- **WS:** `ws(s)://<host>/note-ws` (`hello`, `note_submit` <-> `welcome`, `note_ack`, `status`, `error`).
- **Tier:** **Hybrid** — Transport is deterministic; optional teacher-side SLM clustering/summarizing of incoming notes on Board is a **Good Candidate**.

### 3.4 `pages/lesson-companion.html` — Floating Lesson Timeline Companion
- **Controls:** Header (title, class/duration badges, Always-on-Top pin, Sync/Refresh, `CMS` button, `?` tour), active phase runner (countdown/overtime clock, Prev/Start-Pause/Reset/Next, progress bar), expandable timeline list (activity/interaction pills, objective/teacher/student/resources), footer elapsed clock. Falls back to 4-phase demo plan if LS `cmt-active-lesson-plan` is empty.
- **Globals:** `toggleAlwaysOnTop`, `syncFromStorage`, `toggleCardExpanded`, `selectPhase`, `nextPhase`, `prevPhase`, `toggleTimer`, `resetCurrentPhaseTimer`, `runInClassManagement`, `startLcCompTutorial`.
- **IPC / BC:** `Desktop.{isAlwaysOnTop, setAlwaysOnTop, openHtml({ pageFile: 'class-management.html' })}`; BC `cmt-lesson-plan-live`.
- **Tier:** **Keep Deterministic** — Focused live phase timer display.

### 3.5 `pages/viewer.html` + `js/viewer/*.js` — Multi-Format Document Viewer & Annotator
- **Formats & Controls:** PDF, Image, EPUB (with TOC), HTML (sandboxed), Markdown (KaTeX + raw toggle), TXT (wrap/mono toggles). Header (Files menu, doc badge/dirty dot, live Search + sentence-context popover, Page stepper, Zoom/Fit, Dictionary, Presentation/Projector mirror, `?` tour). Annotation bar (Pan, Pen, Highlighter, Text Note, Eraser, Laser Pointer, colors, stroke size, Undo/Redo/Clear, Read Aloud play/pause/stop + TTS Voices, Thumbnails). Selection pill (Dictionary + Read Aloud selection). Sidecar JSON annotation persistence & flattened PDF export.
- **Modules & Exports:**
  - `js/viewer/viewer-formats.js` -> `window.ViewerFormats` (`detectFormat`, `isSupportedFilename`, `getFormatCategory`, `guessMime`, `escapeHtml`, `sanitizeHtmlFragment`, `parseEpubArchive`, `renderMarkdownToElement`, `createHtmlSandboxIframe`, `renderTextToElement`).
  - `js/viewer/viewer-read-aloud.js` -> `window.ViewerReadAloud` (`init`, `togglePlayPause`, `speakSelection`, `readFromPage`, `extractPageText`, `getSelectedText`, `stop`, `isActive`).
  - `js/viewer/viewer-search.js` -> `window.ViewerSearch` (`init`, `onDocumentLoaded`, `onDocumentDestroyed`, `focusSearch`, `clearSearch`, `closePopover`).
- **IPC / BC:** `Desktop.{openTool,openNative,checkFileOpen,statByPath,readByPath,readDiskFile,saveJson,readJson,updateSessionContext,printToPdf,getExportRoots,listByPath,pickAndReadFile,isPdfPresentationOpen,openPdfPresentation,onPdfPresentationClosed,pdfPresentationCommand,openDictionary}`; `electronApi.{disableVisualZoom,onPdfZoom,openHtml}`; BC `cmt-pdf-presentation`.
- **Tier:** **Hybrid** — Rendering/annotations/mirroring deterministic; Read Aloud is **Already Local AI** (`TtsService` / Piper); adding "Summarize / Explain Selection" via `SlmService` is a **Good Candidate**.

### 3.6 `pages/web-viewer.html` — Sandboxed Web Page Viewer
- **Controls:** Back, Forward, Reload, loading dot, URL bar (`https://` auto-prefix), Copy URL, Save to Bookmarks (`BookmarksService.add`, tag `#web`), Open in Default Browser. Uses Electron `<webview>` (`allowpopups`) or sandboxed `<iframe>` fallback. URL params: `url`, `title`.
- **IPC:** `Desktop.{isElectron, openExternal}`.
- **Tier:** **Keep Deterministic** — Safe isolated browser window.

### 3.7 `pages/board-overlay.html` + `js/pages/board-overlay.js` — Desktop Annotation Overlay
- **Controls:** Draggable toolbar over any OS window: Cursor/Passthrough mode, Pen, Highlighter, Eraser, 5 colors, 3 stroke sizes (4/8/14), Undo (`Ctrl/Cmd+Z`), Clear, Snap (Screen/Window capture picker modal), Return to Board (`Esc`).
- **Key Functions:** `resizeCanvas`, `drawStroke`, `redrawAll`, `scheduleRedraw`, `syncPassthrough`, `setTool`, `finishStroke`, `closeCapturePicker`, `renderCaptureSection`, `loadCaptureSources`.
- **IPC:** `setOverlayPassthrough`, `closeDesktopOverlay`, `getScreenSources`, `startScreenRegionCapture`, `onOverlayCaptureDone`.
- **Tier:** **Keep Deterministic** — OS window passthrough and 60fps ink.

### 3.8 `pages/screen-cropper.html` + `js/pages/screen-cropper.js` — Region Capture Cropper
- **Controls:** Frozen screenshot background with dim overlay, drag-to-select box with live `W x H` readout, right-click/`Esc` cancel, crops selection to `image/webp` (quality `0.92`).
- **Key Functions:** `cancelCapture`, `updateSelectionBox`, `commitCrop`, `init`.
- **IPC:** `electronApi.{getCropperImage, completeScreenRegionCapture, cancelScreenRegionCapture}`.
- **Tier:** **Hybrid** — Capture/crop deterministic; optional OCR on cropped region uses **Already Local AI** (`ipc-ocr.js`).

### 3.9 `pages/audit-console.html` + `js/pages/audit-console.js` — Live Diagnostics & Performance Console
- **Controls:** Pause/Resume, Auto-scroll, Always-on-Top Pin, Copy logs, Export `.txt`/`.json`, System Info modal (hardware + AI/Speech tier evaluator), Free Memory, Clear buffer, `?` tour. Stats bar (Windows, CPU/RAM/Lag + peaks, Server port, AI status ONNX/GGUF/GPU/Whisper, Spikes panel with **AI Analyze** & Reset Peaks). Filter bar (11 level chips, source select, search + regex `.*`). Expandable JSON payloads.
- **Key Functions:** `_compileMatcher`, `_matchesFilter`, `_createRowEl`, `_rebuildVisibleList`, `_appendBatch`, `_jumpToLogId`, **`_analyzeSpikeWithAi`**, `_renderSpikesPanel`, `_formatLlamaGpuInfo`, `_renderAiStatus`, `_applyStats`, `_exportLogs`, `_evaluateTier`, `_renderSystemInfo`, `_openSystemInfoModal`.
- **IPC:** `Desktop.{auditGetStats,auditGetSnapshot,auditSetAlwaysOnTop,auditGetSystemInfo,auditFreeMemory,auditClear,auditResetPeaks,onAuditLogBatch,onAuditSpike,onSlmHostEvent,slmGetConfig,whisperGetConfig,slmHostGetState,saveFile}`.
- **Tier:** **Hybrid** — Telemetry/logging deterministic; spike root-cause analysis (`_analyzeSpikeWithAi` via `SlmService`) is **Already Local AI**.

### 3.10 `pages/how-to.html` + `js/pages/how-to-events.js` — Built-in Searchable User Manual
- **Controls:** 4-language switcher (`en`, `fr`, `it`, `de`), Expand/Collapse All, Back to Launcher, live Search bar & ranked snippet modal, collapsible sidebar covering 30 `.tool-section` entries, accordions, direct launch buttons to tools/README/user folders.
- **Key Functions:** `goBack`, `openTool`, `openUserFolder`, `openReadme`, `revealReadme`, `navTo`, `navToAccordion`, `toggleAccordion`, `expandAll`, `collapseAll`, `switchLang`, `buildSearchIndex`, `searchDocumentation`, `executeModalSearch`, `openSearchModal`, `closeSearchModal`, delegated listeners in `how-to-events.js`.
- **IPC:** `Desktop.{isElectron, goToLauncher, openTool, openNative, showInFolder}`.
- **Tier:** **Keep Deterministic** — Static documentation. *(Optional future **Good Candidate**: local Q&A/RAG over manual sections.)*

### 3.11 `pages/about.html` — About Dialog
- **Controls:** Static app icon, title, version badge (fetches `../package.json`, fallback `1.1.3`), bilingual EN/FR description, and credits.
- **Tier:** **Keep Deterministic** — Static metadata page.

---

## 4. Shared Services — Deep Reference (`js/shared/*`, 42 Non-AI Modules)

> AI-specific and dev-gate shared modules (`slm-*`, `speech-transcriber`, `whisper-*`, `tts-*`, `ai-*`, `document-wordbank-*`, `dev-features`) are documented in **Section 1**.

### 4.1 Cross-Tool Data, Linking & State (20 Modules)

| Service (Lines) | Global / Export & Key Methods | Storage / BC / IPC | Role & Delegation Tier |
|---|---|---|---|
| `links-service.js` (6,118) | `LinksService` (UMD): `parseUrn`, `makeUrn`, `canonicalizeUrn`, `normalizeTag`, `loadRegistry`/`saveRegistry`, `registerEntity`, `addLink`/`removeLink`, `cascadeLessonCompetencesToBoardAndPlanner`, `updatePath`, `on` | `links-registry.json`, `students.js`, `class-groups.js`, `administrative-groups.json`, `lessons/`, `grades`, `board-sessions-backup.json`; BC `cmt-gradesheet-nav` | Central bidirectional entity link graph, `#tagging`, contextual inheritance, and deep-link routing. **Keep Deterministic.** |
| `tag-link-modal.js` (5,867) | `TagLinkModal` (UMD): `open`, `close`, `openStudentDossier`/`openDossier`, `closeStudentDossier`, `openDossierPdfExportModal`, `closePreview`, `renderBadgeHtml` | Reads rosters, docs, banks, tests, mindmaps; IPC `openTool` | Universal modal for tagging, linking entities, and exporting 360 student dossiers. **Hybrid** *(dossier prose recap is a **Good Candidate**).* |
| `bookmarks-service.js` (395) | `BookmarksService` (UMD): `init`, `getAll`, `get`, `add`, `update`, `delete`, `search`, `parseNetscapeHtml`, `importFromHtml`, `exportToHtml` | `user/bookmarks.json` (LS `cmt_bookmarks_registry`) | Persistent web bookmarks with Netscape HTML import/export & `LinksService` sync. **Keep Deterministic.** |
| `competence-aggregator-service.js` (1,833) | `CompetenceAggregatorService` (UMD): `loadAllCompetences`, `getDetailedLines`, `composeDescription`, `openDetailPopover`, `applyClassPrefilters`, `compileGroupCompetencePortfolio`, `load/save/add/removeCompetenceLink` | `customCompetences`, `customDescriptors`, `lesson-competences.json`, `competence-links.json`, `class-groups.js`, `planner-config.js` | Cross-tool curriculum competence loader and portfolio aggregator. **Hybrid** *(gap summary is a **Good Candidate**).* |
| `state-store.js` (304) | `window.StateStore` (UMD): `createStore`, `bindElements`, `readForm`, `writeForm` | In-memory | Slice-based reactive store, `data-bind` patcher, form serializer. **Keep Deterministic.** |
| `dom-sync.js` (299) | `window.DomSync` (UMD): `setText`, `setClass`, `setAttr`, `patchListByKey`, `computeWindowRange`, `renderWindowedRows` | Pure DOM | 60fps in-place DOM mutation and keyed/windowed list patching. **Keep Deterministic.** |
| `student-name-utils.js` (88) | `StudentNameUtils`: `formatFirstLastInitial`, `formatInitials`, `formatStudentDisplayName` | Pure helper | Consistent student display-name formatting. **Keep Deterministic.** |
| `session-tags.js` (246) | `SessionTags` (UMD): `PRESET_TAGS`, `normalizeTagValue`, `normalizeTags`, `hasExamTag`, `getTagLabel`, `renderTagPillsHtml`, `renderTagPicker` | Pure helper | Session tag normalization, exam detection, and picker UI. **Keep Deterministic.** |
| `administrative-groups.js` (3,988) | `window.ADMIN_GROUPS_CONFIG`, `loadAllData`/`saveAllData`, `switchMainTab`, `setInfraction`, `removeStudentFromRoster`, `exportHtmlToPdf/Xlsx/Csv/Html` | `class-groups.js`, `students.js`, `administrative-groups.json`, `admin-groups-config.json` | Admin groups, infraction/period tracking, roster sync, and exports. **Keep Deterministic.** |
| `badge-sets-service.js` (267) | `BadgeSets`: `getDefaultDefs`, `listSets`, `loadSet`, `resolveForClass`, `findBadgeDef` | `customBadges` | Loads/caches per-class participation badge sets. **Keep Deterministic.** |
| `mode-sets-service.js` (333) | `ModeSets`: `getDefaultDefs`, `listSets`, `loadSet`, `resolveForClass` | `customModes` | Loads/caches per-class classroom working mode sets. **Keep Deterministic.** |
| `role-sets-service.js` (238) | `RoleSets`: `getDefaultDefs`, `listSets`, `loadSet`, `resolveForClass`, `findRoleDef` | `customRoles` | Loads/caches per-class student role sets. **Keep Deterministic.** |
| `participation-grading.js` (1,282) | `ParticipationGrading`: `getConfiguredBadgeDefinitions`, `resolveBadgeData`, `countBadgeSentiment`, `getStudentBadgeCounts`, `evaluateExpression`, `calculateCriterionPoints`, `calculateProvisionalGradeDetails`, `loadRulesFromDisk`, `computeLinkedTestPayload`, `freezeLinkedGradeSheetTestsDirect` | `groupParticipation/pt-rules.js`, `pt-deleted.js`, `grades` | Shared participation scoring formulas & Grade Sheet test syncing/freezing. **Keep Deterministic.** |
| `scoring-motivators.js` (139) | `ScoringMotivators`: `isEnabled`, `pick`, `MOTIVATOR_KEYS` | LS `cmt-scoring-motivators-enabled` | Optional encouragement/milestone messages for scoring flows. **Keep Deterministic.** |
| `wordbank-schema.js` (257) | `WordbankSchema` (UMD): `CANONICAL_TO_SHORT`, `ALIAS_TO_CANONICAL`, `normalizeWordbankRecord/Array`, `compactWordbankRecord/Array` | Pure helper | Canonical schema normalization and compaction for wordbanks. **Keep Deterministic.** |
| `lexical-graph.js` (363) | `LexicalGraph` (UMD): `RELATION_FIELDS`, `SYMMETRIC_FIELDS`, `buildLexicalGraph`, `getNeighborhood`, `scanAsymmetricLinks`, `scanSharedSynonymCandidates`, `collectBoardCluster` | Pure helper | Read-only lexical relation graph and Board cluster builder. **Keep Deterministic.** |
| `epub-yaml-service.js` (1,018) | `EpubYamlService` (UMD): `parseZipEntries`, `buildZipBytes/Blob`, `toYaml`/`parseYaml`, `extractEpubStructure`, `has/read/injectDistantReadingYaml` | EPUB zip buffers | Reads/generates/injects distant-reading YAML inside EPUB archives. **Keep Deterministic.** |
| `lesson-creator-service.js` (3,777) | `LessonCreatorService` (UMD): `createBlankLessonPlan`, `createBlankSequence`, `recalculateDuration`, `DEFAULT_*`, `LESSON_TEMPLATES` | Pure data/export builders | Lesson plan schema, templates, timing math, CSV/text builders. **Keep Deterministic.** |
| `test-creator-service.js` (7,088) | `TestCreatorService` (UMD): `sanitizeFilename`, `resolveHeaderLabel/InstructionsText/MaterialText/ScaleName`, `exportToMarkdown`, `EXERCISE_TYPES` | `customExercises`, `grades` | Test/exercise schema, multilingual labels, variants, and export logic. **Keep Deterministic.** |
| `css-cascade-inspector.js` (1,141) | `CssCascadeInspector` (UMD): `parseCssRulesRecursive`, `parseDeclarationsList`, `computeSpecificity`, `markOverriddenDeclarations`, `collectElementInfluences`, `renderCascadeInto`, `renderComputedInto` | Pure DOM/CSS helper | CSS specificity & computed-style inspector for Doc Editor and CSS Studio. **Keep Deterministic.** |

### 4.2 Export, Import, Media & UI Infrastructure (22 Modules)

| Service (Lines) | Global / Export & Key Methods | Storage / BC / IPC | Role & Delegation Tier |
|---|---|---|---|
| `export-styles-service.js` (1,366) | `ExportStylesService`: `DEFAULT_STYLE_ID`, `loadAvailableStyles`, `getStyleContent`, `getExportTools`, `hydrateFromExportConfig`, `get/setDefaultStyle`, `get/setSelectedStyle`, `applyStyleToAllExports`, `saveCustomStyle` | `user/export-config.json`, `user/export-css/`; BC `cmt-export-styles-updated` | Built-in/custom export CSS themes and per-tool overrides. **Keep Deterministic.** |
| `export-lang-service.js` (170) | `window.ExportLangService`: `SUPPORTED_LANGS`, `LANG_OPTIONS`, `get/setSelectedLang`, `resolveLang`, `renderLangSelector`, `withExportLang` | Delegates to `window.i18n` | Independent export-language selector and scoped wrapper. **Keep Deterministic.** |
| `export-roots.js` (173) | `ExportRootsService`: `slugify`, `isReservedFolder`, `targetFor`, `list`, `saveAll`, `add`, `update`, `remove`, `promptNewRootFolder` | IPC `get/saveExportRoots` (LS fallback) | User-defined custom export root folders. **Keep Deterministic.** |
| `board-export-service.js` (3,660) | `window.BOARD_SESSION_EXPORT`: `renderSessionToSvg`, `renderSessionToCanvas`, `generatePagesPdfHtml`, `exportPagesPdf`, `exportSnapshotPagesPdf`, `exportCanvasPagesPdf`, `generateVocabTableHtml`, `normalizeBoardData`, `preloadAllMediaDataUrls` | `app`, `mindmaps` | Headless Board SVG/Canvas/PDF/vocab-table rendering engine. **Keep Deterministic.** |
| `universal-importer.js` (3,994) | `UniversalImporter` (UMD): `open`, `close`, `switchDomain`, `switchSubType`, `toggleItem`, `closeExportDialog`, `getItemText`, `formatStudentName` | `customData/`, `students.js`, `class-groups.js`, `plans.js` | Multi-domain import/insert wizard. **Hybrid** *(semantic search/ranking across domains is a **Good Candidate**).* |
| `import-utils.js` (655) | `window.ImportUtils`: `parseFile`, `setStartRow`, `applyMapping`, `loadStudentRoster`, `loadClassGroupsData`, `buildStudents/GroupsFileContent`, `syncStudentEnrollments`, `findStudentMatches` | `user/students.js`, `user/class-groups.js` | Shared CSV/XLSX/PDF parsing, column mapping, and roster builders. **Hybrid** *(AI column mapping assist is a **Good Candidate**).* |
| `media-converter-service.js` (446) | `MediaConverterService`: `checkEngine`, `getEngineStatus`, `probe`, `convert`, `videoToAnimatedWebp`, `extractAudio`, `slowDownForListening`, `normalizeVoice`, `openMediaConverter`, `renderTimeline` | BC `cmt-media-converter`; IPC `media*` | FFmpeg + Web Audio media conversion & timeline rendering bridge. **Keep Deterministic.** |
| `media-audio-encoder.js` (286) | `MediaAudioEncoder`: `encodeWav`, `normalizeBuffer`, `sliceBuffer`, `changeSpeed`, `concatBuffers`, `applyFade`, `decodeAudioData`, `createAnimatedWebp` | Pure Web Audio / Canvas | Client-side WAV encoding, trimming, speed change, animated WebP. **Keep Deterministic.** |
| `i18n.js` (387) | `window.i18n`: `t`/`getLocale`, `setPageLang`, `set/getExportLang`, `withExportLang`, `applyTranslations`, `ensureLangLoaded(Async)`, `SUPPORTED_LANGS` | LS `cmt-lang-*`, `cmt-general-config` | Lazy-loading 4-language (`en`, `fr`, `de`, `it`) i18n runtime. **Keep Deterministic** *(offline dev translation drafting only).* |
| `dialogs.js` (2,861) | `CmtModal`, `cmtEscapeStack`, `showToast`, `showConfirm`, `showPrompt`, `showTimedConfirm`, `showDataChangedBanner`, `showUsbSyncPromptBanner`, `showExportSuccessPopup`, `promptExportDestination`, `cmtLinkExportedFile` | IPC sync/USB/backup/crash hooks | Unified Light Neobrutalist modal/dialog/toast/export/banner system. **Keep Deterministic.** |
| `menus.js` (432) | `CmtPopup`, `CMT_APPS`, `initHamburger`, `setLang`/`setPageLang`, `updateLangButtons`, `closeDbPopup`/`closeSettingsPopup` | `app-settings.json`, `config.js`; IPC `openTool` | Shared header, hamburger menu, language switcher, popups. **Keep Deterministic.** |
| `color-picker.js` (1,023) | `UnifiedColorPicker` / `cmtColorPicker`: `open`, `close`, `openForInput`, `get/setValue`, `parseColor`, `formatCssColor`, `isValidColor` | Pure UI | Light Neobrutalist color picker popover. **Keep Deterministic.** |
| `pins.js` (197) | `window.Pins`: `get/savePins`, `pinItem`, `unpinItem`, `isPinned`, `updatePin`, `movePin`, `reorderPins`, `updatePinPath` | `pinned-items.json` (LS `cmt-pinned-items`) | Pinned items registry synced with `LinksService.updatePath`. **Keep Deterministic.** |
| `qr-code.js` (356) | `CmtQrCode`: `generateMatrix`, `toSvg`, `toDataUrl` | Pure helper | Zero-dependency QR code generator. **Keep Deterministic.** |
| `quick-switcher.js` (1,136) | `window.QuickSwitcher`: `open`, `close`, `ensureLoaded`, `search`, `openForTarget`, `launchAction` | BC `cmt-dictionary`, `cmt-ai-studio`; IPC `quickSwitcherIndex`, `openTool/Html/Native` | Global `Ctrl+K` switcher across tools, classes, students, files, dictionary. **Hybrid** *(natural-language intent fallback is a **Good Candidate**).* |
| `remote-host.js` (483) | `RemoteHost`: `register`, `pushStateNow`, `pushStateDebounced`, `openEasyWizard`, `onStatus`, `getLastStatus`, `isFeatureEnabled` | IPC `remote*` | Host-side mobile remote SDK & Easy Connect wizard. **Keep Deterministic.** |
| `shortcuts-modal.js` (148) | `window.ShortcutsModal`: `open`, `close`, `renderTable` | Pure UI | Shared keyboard-shortcuts modal. **Keep Deterministic.** |
| `sync-backup-modal.js` (379) | `SyncBackupModal`: `start`, `minimize`, `restore`, `finish`, `close`, `isOpen`, `isMinimized` | Pure UI | Sync/backup progress modal with floating corner popover. **Keep Deterministic.** |
| `tutorial.js` (232) | `window.Tutorial`: `start(steps, labels)` | Pure UI | Shared spotlight interactive tour engine. **Keep Deterministic.** |
| `window-helper.js` (1,183) | `Object.freeze(window.WindowHelper)`: `open`, `close`, `toggle`, `loadPresets`, `applyPreset` | LS `cmt-window-presets` | Global `Ctrl+Shift+W` window arrangement helper. **Keep Deterministic.** |
| `wizard.js` (322) | `CmtWizard`: `open(config)`, `close()` | Pure UI | Shared step-by-step wizard modal component. **Keep Deterministic.** |
| `dictionary.js` (648) | `startDictionaryTour`, `applyTranslations`, `t`/`tFmt` | BC `cmt-dictionary`, `cmt-wordbanks`; IPC `dictionary*` | Quick Dictionary renderer delegating parsing/search to worker. **Hybrid** *(contextual usage explanations are a **Good Candidate**).* |

---

## 5. Main Process, IPC Modules, Workers & Local Servers

### 5.1 Electron Main & Core Files

- `electron-main.js` — Window lifecycle, menus, zoom, file I/O (`app:read-file`, `app:save-file`, `app:list-files`, `app:read-by-path`, `app:duplicate-by-path`), data location & migration (`app:get-data-location`, `app:pick-data-location`, `app:migrate-data-location`, `app:reset-data-location`), timer window (`app:open-timer-window`, `app:timer-*`), external/web window openers, and `app:fetch-url`. **Keep Deterministic.**
- `electron-preload.js` & `electron-bridge.js` — Secure `contextBridge` API (`window.electronApi`) and unified renderer wrapper with web fallback. **Keep Deterministic.**

### 5.2 Main-Process IPC & Service Modules (`js/main/*`)

| Module | IPC Prefix / Responsibility | Delegation Tier |
|---|---|---|
| `ipc-ai-host.js` | `slm:host-*`, `slm:get-studio-config`, `slm:save-studio-config` — Shared AI Host broker & llama.cpp router | **Already Local AI** |
| `llama-server-host.js` | Native `llama-server` process lifecycle, SSE streaming, idle auto-dispose | **Already Local AI** |
| `piper-tts-host.js` & `ipc-tts.js` | `tts:*` — Piper neural TTS binary, voice catalog, WAV synthesis | **Already Local AI** |
| `ipc-ocr.js` | `ocr:ensure-lang` — Offline OCR language model cache | **Already Local AI** |
| `ipc-media-ai.js` | `llama:*`, `slm:*`, `whisper:*`, `media:*` — AI/media engine & model downloads, FFmpeg probe/convert/render | **Keep Deterministic** (asset/process manager) |
| `ipc-file-ops.js` | `app:copy-by-path`, `move-by-path`, `delete-by-path`, `rename-*`, `stat-*`, `quick-switcher-index`, `migrate-class-uuids`, `get-system-fonts` | **Keep Deterministic** |
| `ipc-doc-export.js` & `odt-converter.js` | `app:export-docx`, `app:export-odt`, `app:read-odt`, `app:clipboard-*` | **Keep Deterministic** |
| `ipc-print.js` | `app:print-pdf`, `app:print-html`, `app:capture-html-image` | **Keep Deterministic** |
| `ipc-export-roots.js` | `app:get-export-roots`, `app:save-export-roots` | **Keep Deterministic** |
| `ipc-archives.js` | `app:archive-time-data`, `list-archives`, `inspect-archive`, `restore-archive`, `delete-archive` | **Keep Deterministic** |
| `ipc-backup-board.js` | `app:backup-zip`, `restore-zip`, `apply-restore-choices`, `*-board-archive` | **Keep Deterministic** |
| `ipc-backup-sync.js`, `backup-worker-client.js`, `sync-diff-merge.js`, `usb-sync-watcher.js`, `tar-utils.js`, `zip-utils.js` | `app:run-backup`, `run-sync`, `apply-sync-choices`, USB watcher, archive utilities | **Keep Deterministic** |
| `ipc-cloud-sync.js`, `cloud-sync-engine.js`, `cloud-sync-adapters.js` | `app:drive-*`, `app:ftp-*`, `app:webdav-*`, `app:*-bak-files` | **Keep Deterministic** |
| `ipc-presentation.js` | `app:open-cms-presentation`, `doc-presentation`, `pdf-presentation`, `oral-presenter`, `mirror-window`, `has-second-display` | **Keep Deterministic** |
| `ipc-desktop-overlay.js` | `app:open-desktop-overlay`, `set-overlay-passthrough`, `*-screen-region-capture`, `get-cropper-image` | **Keep Deterministic** |
| `ipc-windows.js` | `app:open-split`, `window-action`, `get-windows-state`, `reorder-windows`, `*-window-preset*` | **Keep Deterministic** |
| `ipc-planner-reminders.js` | `planner:reload-entries`, `planner:reminder-dismiss` | **Keep Deterministic** |
| `ipc-remote-quiz.js` | `app:remote-*`, `app:quiz-*` | **Keep Deterministic** |
| `ipc-system-dict.js` & `dictionary-service.js` | `dictionary:*`, `app:get-session-state`, `report-renderer-error`, `get-crash-dumps`, `get-screen-sources` | **Keep Deterministic** |
| `ipc-audit.js` | `audit:*` — Memory/performance snapshot, logging, peaks, console window | **Keep Deterministic** |

### 5.3 Background Workers (`js/workers/*`)

| Worker | Runtime | Role & Purpose | Delegation Tier |
|---|---|---|---|
| `slm-worker.js` | Web Worker | Offline ONNX SLM text generation via Transformers.js | **Already Local AI** |
| `speech-worker.js` | Web Worker | Offline Whisper-Tiny speech-to-text transcription | **Already Local AI** |
| `dictionary-worker.js` | Node `worker_threads` | In-memory multi-bank dictionary indexing and fast search | **Keep Deterministic** |
| `backup-worker.js` | `utilityProcess` / `worker_threads` | Offloads recursive file collection, CRC32, zlib compression, and backup writes | **Keep Deterministic** |

### 5.4 Local HTTP & WebSocket Servers (`js/server/*`)

| Server | Endpoints | Role & Purpose | Delegation Tier |
|---|---|---|---|
| `classroom-server.js` | `/quiz-ws`, `/note-ws`, `/cms-ws`, `/remote`, `/quiz-player.html` | Combined Node HTTP/WebSocket relay for multiplayer quizzes, student note submissions, and mobile remote control | **Keep Deterministic** |
| `quiz-multiplayer-server.js` | HTTP + WS (default port `8787`) | Standalone multiplayer quiz server saving results to `user/game-results/game-results.js` | **Keep Deterministic** |
