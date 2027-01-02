# Class Management Tools — User Guide

Welcome to the **Class Management Tools** comprehensive documentation. This guide details every tool, feature, configuration option, and cross-app integration in the desktop suite.

---

## Table of Contents

<details open>
<summary><strong>Expand / Collapse Table of Contents</strong></summary>

- [How to Begin](#how-to-begin)
  - [1. Place the app in a writable folder](#1-place-the-app-in-a-writable-folder)
  - [2. First launch checklist](#2-first-launch-checklist)
- [Overview](#overview)
- [Cross-App Connections](#cross-app-connections)
  - [Shared Class Data & Student Display Names (`class-groups.js` & `students.js`)](#shared-class-data--student-display-names-class-groupsjs--studentsjs)
  - [Term Date Sync (Group Editor ↔ Planner)](#term-date-sync-group-editor--planner)
  - [Planner → Grade Sheet (Automatic Test Linking)](#planner--grade-sheet-automatic-test-linking)
  - [Class Management ↔ Grade Sheet (Live Test Absence Synchronization & Exam Sessions)](#class-management--grade-sheet-live-test-absence-synchronization--exam-sessions)
  - [Planner ↔ Class Management (Event UUID & Session Linking)](#planner--class-management-event-uuid--session-linking)
  - [Planner ↔ Lesson Creator (Slot Integration & Lesson Plans)](#planner--lesson-creator-slot-integration--lesson-plans)
  - [Class Management ↔ Lesson Creator (Automatic Lesson Runner HUD)](#class-management--lesson-creator-automatic-lesson-runner-hud)
  - [Board ↔ Planner (Lesson Tagging)](#board--planner-lesson-tagging)
  - [Class Management ↔ Board (Live Sync & Floating Timer)](#class-management--board-live-sync--floating-timer)
  - [File Manager → Board (Reopen Saved Sessions & `.cstz` Archives)](#file-manager--board-reopen-saved-sessions--cstz-archives)
  - [Class Plan ↔ Class Management (Shared Seating Plans)](#class-plan--class-management-shared-seating-plans)
  - [Universal Exports ↔ Document Editor (One-Click Handout & Document Ingestion)](#universal-exports--document-editor-one-click-handout--document-ingestion)
  - [Presentation Windows](#presentation-windows)
  - [Shared Cross-App WYSIWYG Helper (`js/shared/wysiwyg/`)](#shared-cross-app-wysiwyg-helper-jssharedwysiwyg)
- [Tool Reference](#tool-reference)
  - [Launcher (`launcher.html`)](#launcherhtml)
  - [General Config (`general-config.html`)](#general-confightml)
  - [Group Editor (`group-editor.html`)](#group-editorhtml)
  - [Import Tool (`import-tool.html`)](#import-toolhtml)
  - [Database Converter (`database-converter.html`)](#database-converterhtml)
  - [Media Studio (`media-converter.html`)](#media-converterhtml)
  - [Dictionary (`dictionary.html`)](#dictionaryhtml)
  - [Planner (`planner.html`)](#plannerhtml)
  - [Lesson Creator (`lesson-creator.html`)](#lesson-creatorhtml)
  - [Test Creator (`test-creator.html`)](#test-creatorhtml)
  - [Class Plan (`class-plan.html`)](#class-planhtml)
  - [Schedule Maker (`schedule-maker.html`)](#schedule-makerhtml)
  - [Oral Marking (`oral-marking.html`)](#oral-markinghtml)
  - [File Manager (`file-manager.html`)](#file-managerhtml)
  - [Class Management (`class-management.html`)](#class-managementhtml)
  - [Board (`board.html`)](#boardhtml)
  - [Games (`learning-tools.html`)](#learning-toolshtml)
  - [Manage Database (`manage-database.html`)](#manage-databasehtml)
  - [Grade Sheet (`grade-sheet.html`)](#grade-sheethtml)
  - [Competence Portfolio (`competence-portfolio.html`)](#competence-portfoliohtml)
  - [Participation Tracker (`participation-tracker.html`)](#participation-trackerhtml)
  - [Administrative Groups (`administrative-groups.html`)](#administrative-groupshtml)
  - [Document Editor (`document-editor.html`)](#document-editorhtml)
  - [Reference Builder (`reference-builder.html`)](#reference-builderhtml)
  - [Viewer (`viewer.html`)](#viewerhtml)
  - [How-To Guide (`how-to.html`)](#how-tohtml)
  - [Data Location (Legacy) (`data-location.html`)](#data-locationhtml)

</details>

---

## How to Begin

### 1. Place the app in a writable folder

Class Management Tools saves all user data (students, grades, sessions, custom settings) directly inside your local data folder. For this to work, **the app folder must be in a location your user account can write to.**

Avoid running the app from:
- `C:\Program Files` or `C:\Program Files (x86)` — Windows blocks writes here
- A read-only network share or an unextracted ZIP archive
- A USB drive with write protection enabled

**Recommended locations:**
- `C:\Users\YourName\Class Management Tools\` (your home folder)
- `Documents\Class Management Tools\`
- The Desktop

If you downloaded a ZIP file, extract the entire folder before launching. Double-clicking inside a ZIP without extracting will prevent the app from saving any data.

> **How to tell if the folder is writable:** Open the app and go to [General Config → Storage & Sync](#general-confightml). If a valid path is shown without error, the app can write there.

---

### 2. First launch checklist

1. **Open the Launcher** — double-click `Class Management Tools.exe` (or run `npm start` / launch script). The [Launcher](#launcherhtml) is the home screen for all tools.
2. **First-Launch Onboarding Modal** — on first launch without a `user/` folder, the Launcher automatically opens the setup wizard:
   - **Language Selection**: Choose your preferred language (English 🇬🇧, French 🇫🇷, German 🇩🇪, or Italian 🇮🇹); the UI immediately translates in real time.
   - **Data Location**: Click **Choose Folder…** to select an existing data directory (USB drive, cloud folder, or previous installation) or **Use Default Location** to proceed with the recommended local directory.
   - **Guided Tour & Manual**: Click **Take a Tour of the Launcher** for an interactive walkthrough, or **Open How-To Guide** for comprehensive documentation.
3. **Create your classes** — open [Group Editor](#group-editorhtml) and add your class groups and student rosters. This step is essential as all tools draw student data from Group Editor.
4. **Explore the tools** — return to the Launcher and open any tool. Each tool features a built-in **?** help button in its toolbar to launch interactive documentation.

---

## Overview

> **Developer & Local AI Reference:** For a complete tiered catalog of every tool, shared service, IPC module, worker, and local server—tagged with suitability for local AI delegation—see [docs/function-reference.md](docs/function-reference.md).

| File | Purpose | Key Connections |
|---|---|---|
| [`launcher.html`](#launcherhtml) | Home screen — one-click access to all tools, collapsible sections with tool count pills and persistent `user/launcher-config.js` sync, startup layout config, sidebar panels (Upcoming Events, To-do, Recent Docs), and per-card customization (custom titles, notes, size %, screen positioning presets) | Central hub |
| [`general-config.html`](#general-confightml) | Global settings across 4 tabs: General (App Identity, Language, PDF Export, Startup & Launch Window Arrangements/Split Screen), Storage & Sync (Data Location, Local Backup formats, Local Sync, Cloud/Server WebDAV/FTP/Google Drive, Backup Files Manager, App Reset), Remote Server (Hosted server & secret), and App Notes | Global application preferences |
| [`group-editor.html`](#group-editorhtml) | Single source of truth for class rosters, active terms, student UUIDs, display name formatting (First/Last, Last/First, Nicknames), and Planner terms | Sinks to all roster-aware tools |
| [`import-tool.html`](#import-toolhtml) | Bulk-import students, classes, word banks, and quizzes from CSV, XLSX, or JSON (with custom static values mapping), or copy media files directly | Populates `students.js`, database, sounds, docs |
| [`database-converter.html`](#database-converterhtml) | Universal bidirectional database & table converter (CSV, XLSX, JSON, TSV, ODS, JSONL, SQL, XML, HTML, Markdown) with live preview, schema editing, and direct CMT application format exports | Sinks to [Manage Database](#manage-databasehtml), [Grade Sheet](#grade-sheethtml), [Competence Portfolio](#competence-portfoliohtml), [Group Editor](#group-editorhtml) |
| [`media-converter.html`](#media-converterhtml) | **Media Studio**: startup activity wizard (Convert / Edit / Create), batch media converter with teacher presets, Movie Maker timeline editor, Audio Recorder, and any-window Video Recorder | Sinks to [Board](#boardhtml), [Oral Marking](#oral-markinghtml), [Document Editor](#document-editorhtml) |
| [`dictionary.html`](#dictionaryhtml) | Lightning-fast offline word bank dictionary search with tiered scope selector (word only, other forms, synonyms/antonyms, full definitions/examples) and dynamic word bank filter | Sourced from `user/custom-data/wordbanks` |
| [`planner.html`](#plannerhtml) | Weekly lesson & test planner with ICS, PDF, CSV, DOCX, and HTML export options, weeks drawer, and linked Board mind maps | Connects to [Grade Sheet](#grade-sheethtml), [Board](#boardhtml), [Class Management](#class-managementhtml), [Lesson Creator](#lesson-creatorhtml) |
| [`lesson-creator.html`](#lesson-creatorhtml) | Neobrutalist lesson planning studio with drag-and-drop phases, curriculum descriptor coverage matrix, live HUD runner in Class Management, and Board mindmap exports | Links to [Planner](#plannerhtml), [Class Management](#class-managementhtml), [Board](#boardhtml) |
| [`test-creator.html`](#test-creatorhtml) | Neobrutalist test authoring studio with 11 exercise types, database linking, Group A/B variants, Seating Plan assignment, criteria rubrics, Grade Sheet sync, and multi-format exports | Links to [Grade Sheet](#grade-sheethtml), [Competence Portfolio](#competence-portfoliohtml), [Class Plan](#class-planhtml), [Manage Database](#manage-databasehtml) |
| [`class-plan.html`](#class-planhtml) | Interactive seating plan designer (Grid, U-Shape, Pods) with PDF, DOCX, XLSX, and CSV export | Shared with [Class Management](#class-managementhtml) |
| [`schedule-maker.html`](#schedule-makerhtml) | Plan oral exam sessions with concurrent prep/exam timing, SEN accommodations, and saved schedules | Feeds into [Oral Marking](#oral-markinghtml) |
| [`oral-marking.html`](#oral-markinghtml) | Run live oral exam sessions with prep/exam timers, criteria scoring, and presenter view | Saves grades directly to [Grade Sheet](#grade-sheethtml) |
| [`file-manager.html`](#file-managerhtml) | Data file browser, rename, move/copy, sync, and backup tool supporting `.cstz` single-file constellation archives | Links directly to [Board](#boardhtml), [Document Editor](#document-editorhtml) & [Viewer](#viewerhtml) |
| [`viewer.html`](#viewerhtml) | Multi-format **Viewer & Annotator**: open and present PDF, image, EPUB, HTML, TXT, and Markdown files with pen/highlighter annotations (PDF/images), TOC navigation (EPUB), dictionary lookup, **POS word highlighting** (Manage Database wordbanks + optional local AI), and secondary display presentation | Links directly to [File Manager](#file-managerhtml), [Manage Database](#manage-databasehtml) & Presentation screens |
| [`class-management.html`](#class-managementhtml) | Live classroom session runner (timer, SVG class modes, ambient soundscapes, scoring, badges, random picker, phone remote (beta)) | Broadcasts to [Board](#boardhtml) & Presentation screens |
| [`board.html`](#boardhtml) | Infinite mind-map canvas, `.cstz` zipped archive storage, autosave, voice recordings with trimming, clock constellation widget, compact presentation mirror toolbar, custom keyboard shortcuts, fit-text, blink animation, **POS word highlighting on notes** (Manage Database wordbanks + optional local AI), student input notes (beta) | Links to [Planner](#plannerhtml), [Class Management](#class-managementhtml) & [Manage Database](#manage-databasehtml) |
| [`learning-tools.html`](#learning-toolshtml) | Student-facing vocabulary and grammar games, multiplayer host (beta), and team mode | Sourced from [Manage Database](#manage-databasehtml) |
| [`manage-database.html`](#manage-databasehtml) | Central curriculum, assessment & learning content database (words, competences, criteria, scales, phases, chips) | Powers [Games](#learning-toolshtml), [Grade Sheet](#grade-sheethtml), [Competence Portfolio](#competence-portfoliohtml) & [Lesson Creator](#lesson-creatorhtml) |
| [`grade-sheet.html`](#grade-sheethtml) | Test & grade tracking per class, term, and criterion with drag-and-drop test reordering, grading scale models, and multi-format export (PDF/DOCX/CSV/HTML) | Linked from [Planner](#plannerhtml), [Oral Marking](#oral-markinghtml), [Participation Tracker](#participation-trackerhtml) |
| [`competence-portfolio.html`](#competence-portfoliohtml) | Curriculum standards coverage tracking, audit timeline, matrix view, and cross-tool grade/lesson aggregation | Sinks from [Grade Sheet](#grade-sheethtml), [Planner](#plannerhtml), [Lesson Creator](#lesson-creatorhtml), [Board](#boardhtml) |
| [`participation-tracker.html`](#participation-trackerhtml) | Participation & attendance analytics dashboard with weekly trend line charts, student score distributions, multi-group comparisons, dynamic window positioning, full i18n, and provisional grading rules | Exports provisional grades to [Grade Sheet](#grade-sheethtml) |
| [`administrative-groups.html`](#administrative-groupshtml) | Comprehensive student administrative tracker, medical & SEN accommodation manager, infraction point scoring, automated sanction rules engine, period chips, student action timeline, and multi-format reports | Syncs with [Group Editor](#group-editorhtml) & master student roster |
| [`document-editor.html`](#document-editorhtml) | Multi-format document editor supporting Typst (`.typ`), Markdown (`.md`), HTML (`.html`), and live OpenDocument Text (`.odt`) round-trip editing (plus `.ods`/`.xlsx`/`.csv` table import) with WebAssembly live preview, Monaco syntax highlighting, native vector PDF, DOCX, ODT, and EPUB 3 eBook export, Mailposting batch student reports, and built-in Syntax Guide | Edits `.typ` / `.md` / `.html` / `.odt` files suite-wide |
| [`reference-builder.html`](#reference-builderhtml) | Modular subject reference manual & textbook builder with customizable module types, pictures, videos, inline & imported quizzes, CMT tool links, global search indexing, and HTML/PDF/MD/ODT export | Indexed in Quick Switcher (`Ctrl+K`) & Launcher search; deep-links via `LinksService` (`cmt:reference:...`) |
| [`css-studio.html`](#css-studiohtml) | **CSS Studio**: visual & Monaco code designer for custom export CSS themes (`user/export-css/*.css`) with 60fps live multi-app preview across all printable tools | Syncs automatically via `ExportStylesService` to Lesson Creator, Test Creator, Document Editor, Grade Sheet, Participation Tracker, Schedule Maker, Class Plan, Planner, Reference Builder, and Administrative Groups |
| [`ai-studio.html`](#ai-studiohtml) | **AI Studio**: standalone offline local AI workspace powered by a single shared SLM host (`pages/ai-host.html`), with **Chat** and DeepL-style **Translate** tabs (side-by-side source/target panes, explicit LLM & language selectors, swap, tone/formality, auto-translate, TTS read aloud, copy, export, and Send to Board / Doc Editor), **multimodal image & audio attachments** (`js/pages/ai-studio-media.js`: offline OCR via `modules/ocr/tesseract.min.js`, Whisper audio-file transcription via `SpeechTranscriber`, FFmpeg WAV conversion fallback, and native `llama-server --mmproj` Vision `image_url` / Audio `input_audio` with auto-selection and one-click chip toggle between Native and OCR/Transcript modes), supporting `@` multi-file context mentions from the user data folder and `#` database schema context add-ons (all 21 app schemas with spec + minimal JSON example, also via the **Schemas** button; removable chips in both Compose Prompt and Follow-up), custom preset prompts with collapsible **Preset Groups** (including optional shared **common prompts** per group) & instant search filtering, mutually exclusive **Limit to N words** / **Unlimited words** toggles (persisted in config and supported in presets and follow-ups), global & per-tool system prompt overrides, rich Markdown/KaTeX/code rendering, Voice Mode (streaming sentence TTS, Whisper mic dictation, pause/speed controls, barge-in), searchable multi-turn history, and **Save .md** full-conversation Markdown export via the shared destination picker (Document Editor, Print Folder, custom root folders, New Root Folder, or system File Picker) | Shares one loaded model across Board, Document Editor, Grade Sheet, Participation Tracker, Manage Database, Viewer, and AI Studio; context-menu **Translate** modal (`js/shared/translate-modal.js`) offers Replace, Duplicate, and Add New Element actions |
| [`how-to.html`](#how-tohtml) | Comprehensive built-in user guide, interactive tool manuals, and local storage inspector with instant Neobrutalist search modal (`Ctrl+K`), keyword previews, keyboard navigation, and target highlight pulses | Accessible from tool headers via **?** buttons and Launcher |
| [`setup-wizard.html`](#setup-wizardhtml) | 7-pillar classroom setup checklist and onboarding wizard with live progress tracking, sample demo data loader, and dual-mode quick/advanced controls | Accessible on startup or from Launcher **More** menu |
| [`data-location.html`](#data-locationhtml) | Legacy data-folder configuration page (superseded by General Config) | Deprecated |

---

## Cross-App Connections

### Shared Side Panel & Detachable Modal System (`js/shared/side-panel.js`, `css/side-panel.css`)
A reusable Light Neobrutalist panel controller that transforms existing modal overlays into **4 user-selectable display modes** while keeping DOM IDs, listeners, and autosave intact:
- **Docked**: Non-blocking right-docked side panel with a drag-to-resize left handle (width persisted per app).
- **Floating**: Draggable, resizable in-page panel using `transform: translate3d(...)` and `requestAnimationFrame` throttling.
- **Centered Modal**: Restores the tool's original backdrop modal layout.
- **Detached**: Opens the live panel inside a separate child `BrowserWindow` (strictly allowlisted `about:blank` popup with `contextIsolation: true`, `nodeIntegration: false`, and `sandbox: true`) and automatically re-docks on window close.

Enabled across **Board** (`Customise`, `Search`, `History`), **Document Editor** (5 modals + custom **Search & Replace & Regex Helper** panel defaulting to **Floating**), **Class Management** (5 modals), **Planner** (14 modals), **Grade Sheet** (28 modals), **Participation Tracker** (19 modals), **Test Creator** (22 modals), **Lesson Creator** (21 modals), **Administrative Groups** (9 modals), **Reference Builder** (8 modals), **Manage Database** (7 modals), **Schedule Maker** (5 modals), **File Manager** (5 modals), and **Group Editor** (4 modals).

### Document Editor Word Annotations (`js/document-editor/augment/*.js`, compat shim `de-word-gloss.js`)
*(Stable feature — always available via the **Annotations** button in Document Editor)*
- **4 Independent Pedagogical Layers**: Toggle and style **Translation**, **Definition**, **IPA**, and **Grammar form** independently from a single untouched Markdown/HTML source document. Per-document v2 metadata (`<!-- cmt-augment: {...} -->` / `<script type="application/json" data-cmt-augment="true">`) automatically migrates legacy `cmt-gloss` metadata with zero data loss.
- **Handout Profiles**: One-click switch between **Clean**, **Scaffolded**, **IPA**, **Glossary**, and **Full** handout editions.
- **Multiple Rendering Surfaces**: Render each layer **Interlinear** (stacked `<ruby>/<rt>`), as **Footnotes** (deduplicated per term), in the **Margin** (side column on wide pages/print with inline fallback on narrow screens), or in an auto-generated semantic **Glossary Box** (top or end of document, alphabetical or appearance order).
- **Linked Wordbank & Batch Tagging**: Built on `LinksService` and `WordbankSchema` canonical fields. Use **Tag Mode (Add to List)** (click words, drag-select phrases, right-click preview pane, or press **`Ctrl+Shift+G`** in code mode) with banner layer pills (`All` / `Gloss` / `Def` / `IPA` / `Gram`) to autofill via multi-field DB lookup or numbered-JSON local AI (`SlmService`). Use **Individual Tags Edit** for the per-word 4-field edit popover or click-to-remove.

### Document Editor Custom Search & Replace + Regex Helper (`js/document-editor/de-search-replace.js`, `de-search-regex-helper.js`)
Replaces Monaco's built-in `Ctrl+F` / `Ctrl+H` find widget across the **Document**, **CSS**, and **Script** editors:
- **4 Display Modes**: Defaults to **Floating** (non-blocking, draggable), switchable to **Docked**, **Modal**, or **Detached OS Window** via `SidePanelController`.
- **Multi-Editor Scope**: Auto-targets the focused editor (`Active`), or manually filter to `Document`, `CSS`, `Script`, or `All Open`.
- **Search & Regex Options**: Match Case (`Aa`), Whole Word (`\b`), Regular Expression (`.*`), Multiline (`m`), DotAll (`s`), Search in Selection, Wrap Around, Preserve Case, live capture-group replacement preview (`$1`, `\n`, `\t`), quick presets, and persisted history.
- **Interactive Regex Helper & Live Results**: Categorized cheat sheet with one-click Insert into Find/Replace, a live regex mini-tester, grouped results list, atomic `Replace All` (single Undo step per editor), `Select All Matches` (multi-cursor), and `Copy Matches`.

### Shared Cross-App WYSIWYG Helper (`js/shared/wysiwyg/`)
A modular, zero-build-step, Light Neobrutalist formatting helper shared across **Document Editor**, **Reference Builder**, **Lesson Creator**, **Test Creator**, and **Grade Sheet**:
- **Hybrid engine**: smart wrap/unwrap/toggle for Markdown/HTML/KaTeX `<textarea>` & `<input>` fields, plus an optional visual `contenteditable` mode with bidirectional sync and a `rAF`-throttled floating selection bar.
- **Formatting & inserts**: bold, italic, underline, strikethrough, superscript, subscript, inline code, highlight, text color, clear format, headings (`H1`–`H3`, paragraph, quote), alignment, bullet/numbered lists, **indent/outdent** (`Ctrl+]` / `Ctrl+[`, plus opt-in `Tab` / `Shift+Tab`), tables, links, images, KaTeX math, fill-in blanks (`[answer]`), page breaks, and live preview toggle.
- **Extensible Option & Preset Registry**: add new options via `WysiwygHelper.registerOption(def)` (with declarative `wrap` rules and `popoverFields` schemas) and compose presets via `WysiwygHelper.registerPreset(name, { extends, add, remove })`. Built-in presets: `minimal`, `inline`, `exam`, `report`, `html`, `full`.

Class Management Tools features deep cross-tool synchronisation. Data edited in one tool instantly propagates across the entire suite.

### Shared Class Data & Student Display Names: `class-groups.js` & `students.js`

[Group Editor](#group-editorhtml) is the single source of truth for all class groups and student data. Every other tool reads from `class-groups.js` and `students.js` dynamically at startup.

| Tool | Shared Data Consumption |
|---|---|
| **Class Management** | Reads active class roster, student UUIDs, group metadata, and student display name preferences |
| **Participation Tracker** | Filters session logs by group and active term dates, displaying formatted student names |
| **Grade Sheet** | Loads student lists per class automatically with formatted student display names |
| **Planner** | Class selection dropdowns for lesson schedules |
| **Games** | Populates Team Mode rosters |
| **Schedule Maker** | Loads student lists and SEN accommodation flags |
| **Class Plan** | Imports student lists for seat assignment |
| **Competence Portfolio** | Aggregates class curriculum coverage, combining planned lessons, delivered activities, and grade evaluations |
| **Lesson Creator** | Loads class groups, year levels, and assigned subjects from Group Editor, Competences, Criteria, and Custom DB with class auto-sync |
| **Test Creator** | Loads class rosters, variant matrices, and assigned subjects from Group Editor, Competences, Criteria, and Custom DB with class auto-sync |
| **Oral Marking** | Reads class rosters and SEN accommodation flags directly for candidate evaluation sessions |
| **Administrative Groups** | Reads student rosters, UUIDs, classes, and synchronizes profile changes |

<details>
<summary><strong>Student Name Display Formatting & Custom Nicknames</strong></summary>

The suite includes flexible student name formatting utilities (`js/shared/student-name-utils.js`). In Group Editor, teachers can configure how student names appear across the application:
- **Global & Group Conventions**: Choose display styles such as *First Last* (e.g., "John Doe"), *Last First* (e.g., "DOE John"), *First only*, or *Last only*.
- **Custom / Preferred Display Names**: Set custom nicknames or preferred names per student without modifying their official legal record.
- All tools across the suite automatically respect the chosen display format.
</details>

<details>
<summary><strong>Live Cross-App Sync Notifications</strong></summary>

When any tool mutates shared configuration (`class-groups.js`, `planner-config.js`, `config.js`), all open tool windows receive a notification banner:
> **"[Tool Name] updated shared data."** → **Reload data** | **Save & reload** | **Dismiss**

- **Reload data**: Refreshes runtime state without losing active session context where possible.
- **Save & reload**: Appears on pages with unsaved edits (e.g., Grade Sheet) to safely save changes before refreshing.
- **Dismiss**: Ignores the banner until manual page reload.
</details>

<details>
<summary><strong>Renaming Safety & Stable UUIDs</strong></summary>

Classes and students are linked by persistent UUIDs (`st-…` for students, UUID v4 for groups). Renaming a class or student in [Group Editor](#group-editorhtml) automatically updates displays across Grade Sheet, Participation Tracker, Planner, and Class Plan without severing historical data links.
</details>

<details>
<summary><strong>Universal Export Standards & Document / Viewer Workflow</strong></summary>

Whenever files are exported from any tool across the suite:
- **"Open File"**: Launches the exported file in the default operating system viewer.
- **"Open with Document Editor"**: Displayed automatically for Markdown (`.md`) and HTML (`.html`) files to open directly in [Document Editor](#document-editorhtml) with Monaco syntax highlighting and live preview. Edits can be saved directly back to the file with `Ctrl+S`.
- **"Open with Viewer"**: Displayed automatically for PDF (`.pdf`), image, EPUB (`.epub`), HTML, TXT, and Markdown files to open directly in [Viewer](#viewerhtml) with high-fidelity rendering, annotations (PDF/images), dictionary lookup, and presentation display modes.
- **"Open Folder"**: Reveals and highlights the exported file or folder in the system file explorer.
- **Automatic Origin Linking**: Exported files (PDF, HTML, Markdown, DOCX, ODT, CSV, images, etc.) are automatically registered in `LinksService` and bidirectionally linked to their origin entity (document, board, test, class, or evaluation).
- **Semantic HTML & Stylesheets**: HTML exports across all tools adhere to the `export-standards` skill, using clean semantic CSS classes and embedded `<style>` blocks rather than repetitive inline styles, enabling rapid re-styling in Document Editor.
- **Quick Save to Database from Reading Views**: Highlight text and right-click inside **Document Editor** (preview pane), **Viewer** (PDF, EPUB, HTML iframe, TXT, Markdown), or **AI Studio** (assistant replies) to open **Save in database…** with 9 bank options (*Word Bank, Sentence Bank, Quote Bank, Dictation Bank, Gap-Fill Bank, Error Bank, Story Bank, Test / Exercise Bank, Quiz Bank*). The Quick Save modal (`js/shared/save-to-database.js` & `css/save-to-database.css`) pre-fills the selected text, lets you pick an existing `.js` bank file or create a new one, generates stable record IDs, and notifies open Database Manager windows.
</details>

<details>
<summary><strong>Multi-Model CSS Export System & Live Preview Engine</strong></summary>

The suite features a centralized CSS export engine (`js/shared/export-styles-service.js`) providing selectable typography, styling, and table formatting for document exports across **Lesson Creator**, **Test Creator**, **Grade Sheet**, **Schedule Maker**, **Planner**, **Administrative Groups**, and **Participation Tracker**:
- **5 Foundation CSS Models**:
  - **Light Neobrutalist**: Warm neutral background (`#f5f5f0`), 2px solid `#333333` charcoal borders, tactile `3px 3px 0 #555555` drop shadows, blocky radii, and Lexend typography.
  - **Modern Minimalist**: Crisp white/slate canvas, refined 1px hairline dividers (`#e2e8f0`), clean sans-serif typography, subtle rounded corners, and alternating table rows.
  - **Classic Academic**: Traditional formal ivory aesthetic, serif typography (Georgia, Garamond), formal booktabs horizontal table rules (no vertical borders), and centered headings.
  - **Plain / Eco (Black & White)**: High-contrast pure monochrome styling with zero backgrounds, zero ink-waste fills, and compact spacing designed for bulk school photocopiers.
  - **Dyslexic & ADHD Friendly**: High-readability OpenDyslexic & Lexend typography, increased letter and line spacing, warm anti-glare ivory canvas (`#fbf9f4`), and chunked visual focus anchors designed for neurodivergent learners.
- **Searchable Style Dropdown**: Interactive filter-as-you-type selector grouping built-in and user custom stylesheets with keyboard navigation and per-tool preference persistence.
- **Live Preview Modals with Zero-Flicker In-Place Sync**: Full-screen live preview modals allow teachers to inspect documents before generating files. Changing styles hot-swaps the `<style id="cmt-export-theme">` inside the iframe DOM in real-time (`smooth-dom-sync`) without reloading `srcdoc`, keeping scroll position intact and eliminating flash.
- **Intelligent Print Pagination & Page-Break Protection**: Export stylesheets enforce natural vertical flow (`break-inside: auto; overflow: visible;`) across exercise and phase cards to eliminate unwanted premature page breaks. Atomic sub-items (MCQ choices, matching pairs, table rows, writing line grids) stay together without breaking internally (`break-inside: avoid;`), while exam headers and exercise titles prevent orphan breaks (`break-after: avoid;`), allowing examinations to paginate smoothly without gaps.
- **User Custom Styles & Live Auto-Discovery**: Teachers can drop custom `.css` files directly into `user/export-css/` (with optional metadata headers `/* Name: ... Description: ... */`), which are automatically discovered and available dynamically across all export tools without requiring an application restart. Custom styles take effect on both standalone HTML documents and vector PDF prints.
- **Per-Export Language Selector (`js/shared/export-lang-service.js`)**: Every export modal, wizard, and direct export destination dialog includes an **Export Language** selector (`Same as app`, `English`, `Français`, `Deutsch`, `Italiano`), allowing teachers to generate documents, reports, and spreadsheets in a different language from the app's UI language without changing global settings.
</details>

<details>
<summary><strong>Unified Light Neobrutalist UI, Modals &amp; Controls (<code>neo-ui.css</code>, <code>CmtModal</code>, <code>CmtPopup</code>)</strong></summary>

All tools share canonical Light Neobrutalist styling and lifecycle controllers across desktop and narrow/split-screen viewports:
- **Canonical CSS Components (`css/neo-ui.css`)**: Standardized `.neo-modal-overlay` / `.neo-modal` (`.neo-modal-sm`/`md`/`lg`/`xl`, `.is-maximized`), `.neo-icon-btn` / `.neo-close-btn` / `.neo-back-btn` / `.neo-save-btn` (SVG icons from `assets/icons/`), `.neo-input` / `.neo-select` / `.neo-textarea`, `.neo-ctx-menu` / `.neo-dropdown`, `.neo-tabs` / `.neo-segmented`, `.neo-badge` / `.neo-chip`, `.neo-table`, `.neo-empty-state`, `.neo-toolbar` / `.neo-filter-bar`, unified scrollbars, and responsive touch/small-screen rules.
- **Unified Modal Lifecycle (`window.CmtModal` in `js/shared/dialogs.js`)**: Provides `CmtModal.open()`, `CmtModal.close()`, `CmtModal.toggleMaximize()`, `role="dialog"` / `aria-modal="true"`, `cmtPushEscapeHandler` LIFO stack integration, focus restoration, `[data-neo-modal-close]` / `[data-neo-modal-max]` delegation, and safe backdrop-click dismissal (requiring both `mousedown` and `click` on the backdrop).
- **Generalized Modal Autosave & Revert (`window.ModalAutosave` in `js/shared/modal-autosave.js`)**: Provides a standardized **450ms debounced autosave** controller for edit and creation modals across Participation Tracker, Grade Sheet, Class Management, Planner, Administrative Groups, Learning Tools, Lesson Creator, and Test Creator. Replaces explicit Save buttons with a live `.neo-autosave-pill` (`Saved` / `Saving...` / `Reverted` / `Complete required fields` / `Save failed`) and a `.neo-revert-btn` that restores the modal-open baseline snapshot (persisting it back and keeping the modal open), with lazy-create + discard-on-Revert support for creation modals and automatic `flush()` on close or entity navigation.
- **Unified Popup & Context Menu Controller (`window.CmtPopup` in `js/shared/menus.js`)**: Provides group mutual exclusion, Escape stack integration, outside-pointerdown dismissal, and `requestAnimationFrame` viewport-edge clamping for dropdowns and context menus.
</details>

<details>
<summary><strong>Universal Tagging, Bidirectional Linking & Context Inheritance</strong></summary>

The suite includes a centralized graph engine and modal manager (`js/shared/links-service.js`, `js/shared/tag-link-modal.js`, `css/tag-link-modal.css`):
- **Universal Linking (`[LINKS: X]` & `[TAGS: Y]`)**: Connect documents, evaluation tests, student submissions, curriculum competences, criteria presets, and files/PDFs together with bidirectional edge tracking stored in `user/links-registry.json`.
- **Autonomous Hierarchy Cascading**: Linking any entity automatically propagates and connects its upward container tree:
  - `student` $\rightarrow$ `class` $\rightarrow$ `level`
  - `board-node` / `board-note` $\rightarrow$ `board`
  - `doc_section` $\rightarrow$ `doc`
  - `phase` $\rightarrow$ `lesson`
  - `test-exercise` $\rightarrow$ `test`
  - `grade_cell` $\rightarrow$ `eval` $\rightarrow$ `class`
- **Inferred Badges & Promotion (`[PROMOTE]`)**: Inferred links are visually distinguished with color-coded Neobrutalist badges (`[AUTO: CLASS]`, `[AUTO: LEVEL]`, `[AUTO: CONTAINER]`, `[INFERRED]`). Teachers can convert any inferred relation into a permanent explicit link in 1 click via `[PROMOTE]`.
- **Student 360° Academic Dossier & Export Studio (`[EXPORT / PRINT DOSSIER]`)**: Clicking or inspecting a student aggregates all Grade Sheet assessments, test scores, weighted semester/annual averages, live Participation Tracker metrics (attendance rate, net engagement points, positive/negative tallies, engagement trends, provisional participation grades, and session timeline history), teacher observations, rubric criteria breakdowns, curriculum competences, delivered lesson plans, linked documents/submissions, and board constellations into a unified multi-dimensional record (`LinksService.getStudentAcademicDossier`). Provides 1-click deep-link navigation directly into Grade Sheet test sheets and Participation Tracker. Features dynamic in-place **Multi-Criteria Sorting** (`Date Newest/Oldest`, `Name A→Z / Z→A`, `Activity / Type`) across both interactive view sections and the **360° Dossier Export Studio** (`#cmt-dossier-pdf-modal-overlay`) with:
  - **Robust Grade Calculations, Swiss Rounding & Dynamic GPA Badges**: Full support for both comma and period decimal notation (e.g., `5,5` and `5.5`). Launcher and File Manager Dossier cards dynamically resolve student test scores and compute GPA marks with Swiss scale color coding ($\ge 5.0$ green, $\ge 4.5$ lime, $\ge 4.0$ amber, $< 4.0$ red), accurately reflecting single-semester, weighted, and override scores rather than falling back to neutral `NO MARKS`. In addition to unrounded weighted averages, computes official Swiss half-point rounded annual averages (`roundedAverage` to nearest 0.5) and supports multi-class student ID resolution with per-class score pills and real-time filtered average recalculation in the Export Studio.
  - **BroadcastChannel Deep Navigation**: Links to evaluations and tests trigger real-time `cmt-gradesheet-nav` broadcast messages to seamlessly jump existing Grade Sheet windows straight to the target class, semester, test column, and student row without reloading or losing unsaved edits.
  - **Interactive In-Place Sorting**: Instant sorting dropdown in the dossier header and export studio allowing teachers to order evaluations, competences, lessons, files, and participation logs chronologically, alphabetically, or grouped by activity type with user preference persistence.
  - **Split-View Live Scaled Preview & High-Fidelity PDF.js Viewer**: Real-time document preview powered by isolated `srcdoc` and dynamic font asset resolution (debounced at 60ms) with interactive zoom controls (`Fit`, `75%`, `100%`, `125%`) and exact `@page` print simulation for A4 and Letter (Portrait/Landscape). In addition, student-attached PDF files inspected in the dossier render through an integrated PDF.js canvas engine with responsive page rendering, zoom controls, and external system viewer fallback.
  - **1-Click Presets**: Quick-select configurations for *Full 360° Dossier*, *Official Transcript*, *Evaluations & Feedback*, and *Executive Summary*.
  - **Granular Elements Selection Menu**: Per-item checkboxes and instant filter search bars for evaluations, competences, lessons, documents, mindmaps, and participation sessions, plus configurable font scaling (`Compact 90%`, `Standard 100%`, `Comfort 110%`).
  - **Participation & Engagement Reporting**: Exportable attendance rate summary, net score badges, engagement trend indicators ($\uparrow / \downarrow / \rightarrow$), provisional grades, teacher observation remarks, and detailed session-by-session history logs.
  - **Vector SVG Mindmap Rendering & Embedding**: Converts linked `.cstz` archives and `.json` board sessions into crisp, high-resolution vector SVG diagrams and topic/concept index tables directly embedded within the printable dossier via the shared Headless Board Export Service (`js/shared/board-export-service.js`). Supports complete geometric shapes, freehand pen drawings, rich sticky notes, rotated nodes, double/dashed borders, and custom palettes.
  - **Standalone Mindmaps PDF Export (`[EXPORT MINDMAPS PDF ONLY]`)**: Compiles all selected board mindmaps into a standalone high-resolution multi-page PDF booklet powered by `BoardExportService` with embedded offline Lexend typography and Universal Destination saving.
  - **Clean Semantic HTML Export (`[EXPORT HTML]`)**: Exports clean semantic HTML with an embedded `<style>` block adhering to the `export-standards` skill, with universal destination saving and 1-click launch into **Document Editor** via `showExportSuccessPopup`.
  - **Direct Vector PDF Export (`[EXPORT PDF]`)**: High-fidelity vector PDF generation via `Desktop.printPdf()` with the Universal Destination Modal and `showExportSuccessPopup`.
- **Neobrutalist Plain-Text Design**: Built without emojis or icons, adhering to clean high-contrast black borders, hard offset shadows, and crisp text badges (`[LINKS: 3]`, `[ADD TAG]`, `[ATTACH FILE]`, `[WORK]`, `[INHERITED: 6E B]`).
- **Contextual Inheritance**: Tests and assignments automatically inherit criteria presets, grading scale models, and target competences from their parent class with an explicit `[INHERITED: ...]` indicator badge.
- **Automated Test Linking (Criteria & Scales)**: In Grade Sheet, tests automatically derive and synchronize universal graph links (`cmt:criteria:...`, `cmt:scale:...`, and `cmt:competence:...`) directly from the Criteria and Grading Scale tabs in the Test Options modal.
- **Import from Test Creator (`[IMPORT FROM TEST CREATOR]`)**: In Grade Sheet, teachers can import any saved test from Test Creator in 1 click, automatically populating the test title, date, scope, scoring scale, and converting all exercises into weighted evaluation sub-criteria with attached curriculum competences.
- **Header & Column Badges (`[TEST]` / `[FILE]`)**: Evaluations linked to Test Creator assessments or attached exam papers / answer keys display clickable Neobrutalist badges in table headers and context menus for instant navigation and preview.
- **Student Work Attachments & Cell Badges (`[WORK]`)**: Student score cells in both the class summary matrix and evaluation sheet display `[WORK]` submission badges for attached exam scans, PDFs, essays, or audio recordings stored safely in `user/attachments/grades/<classId>/<evalId>/` with 1-click in-app preview.
- **Cross-Window Synchronisation**: Edge and tag modifications instantly notify all active windows via `BroadcastChannel ('cmt-links-sync')`, updating link badges in real time without tearing down the DOM.
</details>

---

### Term Date Sync: Group Editor ↔ Planner

Group Editor's **Active Context** defines the current school year, term (S1/S2), and start/end dates.
- **Option A (From Group Editor)**: Under **Planner Terms**, click **+ New Term** → **Save to Planner** to sync term dates directly into `planner-config.js`.
- **Option B (From Planner)**: In Group Editor Active Context, click **↕ Planner** to pull start and end dates from an existing Planner term.

---

### Planner → Grade Sheet: Automatic Test Linking

Creating an entry of type **Test** in [Planner](#plannerhtml) automatically verifies if a corresponding class exists in [Grade Sheet](#grade-sheethtml). If an open test slot is available, the test is registered automatically in Grade Sheet and a green indicator badge confirms the link.
- **Duplicate Prevention**: If a test slot with matching date and topic already exists, Planner links directly to that existing test instead of allocating redundant duplicate slots.
- **Bidirectional Deletion & Unlinking**: Deleting a test in Grade Sheet automatically unlinks and shifts linked Planner entries (`gsLink` and `_gradeRef`), preventing deleted tests from resurrecting on subsequent synchronization runs.

---

### Class Management ↔ Grade Sheet: Live Test Absence Synchronization & Exam Sessions

- **Live Absence & Presence Synchronization**: Marking a student absent or present in [Class Management](#class-managementhtml) (via right-click context menu or awarding/removing the `RV` Renvoi badge) during an Exam Session or when a test is active instantly updates the associated evaluation in [Grade Sheet](#grade-sheethtml) in real time over `BroadcastChannel ('cmt-grades')`. Absent students are dynamically excluded from remaining correction tallies and marked with distinct `.student-row-absent` styling and `ABSENT` badge pills in Grade Sheet.
- **Offline & Closed-Window Disk Persistence**: Even if Grade Sheet is closed, Class Management directly reads and updates the test evaluation record on disk (`user/grades/<classFolder>/<sem>-test-<idx>.js`), ensuring that opening Grade Sheet later immediately reflects the accurate list of absent students without data loss or sync conflicts.
- **Bi-Directional Test Absence Mirroring**: Toggling student attendance in Grade Sheet (via right-clicking a student row and selecting **Mark as absent** / **Mark as present**) broadcasts `grade-absence-changed` events back to Class Management, updating student attendance flags on the roster card in real-time.
- **Exam Session Grade Sheet Quick Link**: When Exam Session mode is activated in Class Management, the system automatically detects associated Grade Sheet tests (via Planner `gsLink` bindings, live open tests, or disk inspection). A dedicated Neobrutalist interactive Grade Sheet link button (`#cm-exam-session-gs-link`) appears directly on the purple Exam Session banner, displaying the linked test title and enabling 1-click deep navigation to jump directly to that test's evaluation sheet in Grade Sheet.
- **Automatic Roster Sync on Session Launch**: Starting an Exam Session in Class Management automatically synchronizes existing class absences into the linked Grade Sheet test's `absentStudentIds`, while simultaneously importing any previously recorded test absences from Grade Sheet onto the live classroom roster.

---

### Planner ↔ Class Management: Event UUID & Session Linking

- **Stable UUIDs**: Every scheduled lesson entry in [Planner](#plannerhtml) is assigned a persistent unique identifier (`entry.id`).
- **Automatic Matching**: When opening [Class Management](#class-managementhtml) on a scheduled teaching day, the app automatically identifies the in-progress timetable slot and binds its exact Planner entry UUID (`plannerEntryId`).
- **Participation & History Integrity**: All live student scoring, participation logs (`user/groupParticipation/`), and Time Machine snapshots record the `plannerEntryId`, cementing the connection between live classroom interaction and scheduled curriculum events.
- **One-Click Launch**: Right-click any slot in Planner (or click the button in the entry edit modal) to launch Class Management pre-configured with that class, date, and entry UUID.

---

### Planner ↔ Lesson Creator: Slot Integration & Lesson Plans

- **Slot Actions**: Right-click any slot in [Planner](#plannerhtml) to Create a new plan in [Lesson Creator](#lesson-creatorhtml), Open an attached plan, Link an existing plan, Unlink, or permanently Delete the lesson plan file from disk.
- **Pure Text Indicators**: Linked slots display a clean, high-contrast text badge (**Lesson Plan** / **Plan de cours**) directly on the calendar card. Clicking the badge opens the plan instantly.
- **Drag-and-Drop Cloning**: Duplicating or dragging a scheduled slot to another day automatically clones the attached lesson plan file on disk with a brand new unique ID.

---

### Lesson Creator ↔ Test Creator: Unified Unit Sequences & End-of-Unit Tests

- **Cross-Tool Unit Sequences**: Connect lessons authored in [Lesson Creator](#lesson-creatorhtml) and assessments created in [Test Creator](#test-creatorhtml) into a unified curriculum progression (e.g. *Unit 3: Ecology & Biodiversity*).
- **1-Click Test Creation for Unit**: Generate matching end-of-unit tests directly from Lesson Creator's Sequence Manager with automatic title and class inheritance.
- **Unit-Wide Vocabulary & Concept Pulling**: In Test Creator, pull vocabulary banks, key concepts, and pedagogical objectives across an **Entire Unit Sequence** to automatically construct comprehensive review assessments and quizzes.
- **Entire Unit Sequence Export**: Export whole teaching units with all lessons and tests into a unified **HTML Booklet** (with interactive Table of Contents), printable **PDF**, multi-sheet **Excel Workbook (.xlsx)**, tabular **CSV**, combined **Markdown** (for Document Editor), or portable **JSON Archive bundle**.
- **Offline AI Generation (Development Feature)**: When **Developer & Beta Features** is enabled in General Config (`aiLessonCreator`, `aiTestCreator`, `aiReferenceBuilder`), **Lesson Creator**, **Test Creator**, and **Reference Builder** provide a structured **AI Generator Modal** powered by the local SLM (`SlmService`). Teachers can generate either **Full Content** or **Structure / Outline Only** (creating lesson phase skeletons, test exercise outlines with types and points, or reference module outlines for the teacher to fill out), as full documents or single blocks, with optional context from active metadata and linked competences.

---

---

### Class Management ↔ Lesson Creator: Automatic Lesson Runner HUD & Sequence Timer Link

When loading a class group in [Class Management](#class-managementhtml) on a date with a scheduled lesson plan, the system detects it automatically. If a single plan exists, it offers to start the **Lesson Runner HUD**, bringing timed activity phases, dynamic timers, and curriculum descriptors into the live session. If multiple plans exist, a clean dialog prompts the teacher to choose.

- **One-Click Sequence Timer Sync**: Click **Sequence** in the Lesson Runner HUD (or **Import Lesson Plan** inside the Sequence Timer builder) to load every lesson phase directly into the multi-step Sequence Timer with its title, duration, and mapped work mode (`Solo` → `Quiet`, `Pairs` → `Talk`, `Small Groups` → `Group`). As each sequence step starts or is skipped—or when you click a phase in the Lesson Runner—both the Lesson Runner HUD and the Presentation window stay synchronized in real time.

---

---

### Offline AI (SLM) — Board Ask AI & Manage Database Autofill

- **Local & private**: Small language models (**SmolLM2 360M Ultra Fast**, Gemma 3 270M / 1B, Qwen 2.5 0.5B / 1.5B, Qwen 3 0.6B / 1.7B, SmolLM2 1.7B, Qwen 1.8B Deep) run offline via transformers.js in a Web Worker with optional WebGPU acceleration (`device: 'webgpu'`) and automatic multi-threaded WASM SIMD fallback (`SharedArrayBuffer` enabled across up to 6 CPU cores). Download/switch/delete tiers in the **AI Models** manager (stored in `user/models/slm/`), with instant search, disk-size (`< 600 MB`, `600 MB - 1.5 GB`, `> 1.5 GB`), **Already downloaded** filters, and rolling **Measured tok/s** speed averages (last 20 valid generations stored in `user/ai-speed-stats.json`, with min/max/last tooltip details and a **Reset stats** action).
- **Optional `llama.cpp` Sidecar & GGUF Support (Desktop)**: In Electron, you can optionally download `llama-server` on demand into `user/tools/llama/` directly from the **AI Models** manager (preferring Vulkan/CPU builds on Windows/Linux and Metal/CPU on macOS) to run **GGUF** models—including curated **Qwen 2.5 1.5B / 3B (GGUF Q4_K_M)** presets, any Hugging Face `*-GGUF` repository, or local `.gguf` files dropped into `user/models/slm/<model-id>/`.
- **Concurrent Multi-Model Support**: Multiple local LLMs (including mixing `llama.cpp` GGUF sidecars and ONNX Web Workers, or running two different models across **Board** and **Manage Database**) can run simultaneously without interrupting each other. Starting a second model opens a Light Neobrutalist confirmation popover warning about RAM/VRAM usage, shared CPU/GPU speed, and out-of-memory risk, with options to **Run Both Models**, **Unload Other & Switch** (when idle), or **Cancel** (plus a *"Don't ask again for this session"* checkbox). Stop/abort actions without an explicit `requestId` are scoped to the calling window so stopping one tool never cancels another tool's generation.
- **Manual / Custom ONNX & GGUF Auto-Discovery & Hugging Face Browser/Import**: Switch to the **Browse Hugging Face** tab in the SLM Manager modal to search Hugging Face models directly (defaulting to **GGUF**, filterable by **GGUF** / **ONNX** / **All formats**, sortable by downloads, likes, or recent updates, with **Load more** pagination and **Inspect & Import** integration)—or click **Import from Hugging Face** / **Paste repo URL / ID** to inspect any repository ID or URL (`onnx-community/*`, `Xenova/*`, or `*-GGUF`), pick an available ONNX or GGUF quantization variant (`q4`, `q4f16`, `q8`, `Q4_K_M`, etc.), and download/install it with 1 click. You can also drop any Transformers.js-compatible ONNX folder (`config.json`, `tokenizer.json`, `onnx/*.onnx`) or `.gguf` file directly into `user/models/slm/` (via **Models Folder** + **Refresh List**). Imported and custom models automatically appear in Board, Manage Database, Document Editor, and General Config.
- **Board Ask AI** (toolbar button and node/note/canvas context menus): Lightweight Q&A popover (`AiStudioPopover`) that uses selected board nodes/notes as optional, clearable context, displays compact **group filter tabs** when custom prompt preset groups are defined, and streams concise answers into an integrated answer panel inside the popover, with **Copy** and **Add as Note** actions. Includes **Summarise Board** (toolbar **AI & Capture → Summarise Board**, canvas right-click menu, AI Studio quick-prompt pill, and Command Palette) to read all nodes, groups, and notes on the current board page and generate a concise AI summary.
- **Board Dynamic Translation for Linked Notes** (`js/board/board-dynamic-translate.js`, gated by `aiBoard`): When creating a **New linked note** from a sticky note via **Quick Translate** or the **Translate Modal**, the translated note automatically links to its source note and updates incrementally via line-level diffing whenever the source text is added or modified (debounced ~1.5s while typing, immediate on blur). Pure additions append directly to the note without overwriting existing content or formatting, deletions remove only the deleted lines without calling the LLM, and edits re-translate only the changed slice. Includes per-target abort of stale requests, cycle protection for multi-hop chains, mirror sync micro-messages, session persistence (`translationLink`), and a mini-action status toggle (click to pause/resume or retry errors, `Shift+Click` to unlink).
- **Board AI Suggestion for Unknown Words** (`js/board/board-ai-suggestions.js`, gated by `aiBoard`): When a word node, a right-clicked note word, or an entry in **Words Not in Database** is not found in `vocabBank` / custom databases, an **AI Suggestion** button queries the local SLM (`SlmService`) to display 3–5 clickable correction chips. Clicking a chip replaces the word in-place with full undo/redo (`conPushUndo()`) and mirror sync support (batch replacement in the Unknown Words modal runs sequentially with live progress and a Cancel button).
- **Manage Database AI Autofill, Per-Task Model Selection & Quick Word List**: schema-driven autofill for all record types in the single-record form (banner / Autofill button, with a field-selection prompt before running and [Local DB] vs [AI] badges), row context menu autofill, and **Batch Autofill** (engine: Local DB + AI fallback, Local only, or AI only; live progress with cancel). Independent **AI Autofill Model** and **AI Check Model** selectors (`mdb-ai-prefs.js`) plus modal options (Batch Autofill engine/scope/overwrite/array strategy/fields/formats, AI Field Picker selections, and Verify Database filters & Include AI Check) persist in `localStorage`. For Word Banks, the **Quick Word List** creator (`quick-word-list-modal.js`) lets teachers paste newline-, comma-, or semicolon-separated words into a new or existing file with live duplicate preview, shared metadata defaults, and optional immediate AI Autofill.
- **Manage Database AI Word Sorting & Most Frequent Filter (`aiWordSorting`, dev-gated)**: Available from the **AI** menu on Word Banks (`js/manage-database/ai-word-sort-engine.js`, `js/manage-database/ai-word-sort-modal.js`, `js/manage-database/word-frequency-filter.js`, `css/manage-database-ai-sort.css`), opens as a **docked side panel** by default via `SidePanelController`. Analyzes words to propose **themes**, **keywords**, or **both** (two-phase chunked local SLM or offline heuristic fallback). Includes a **Most Frequent** general-usage / teaching-priority filter (both in the main `#filter-bar` popover and inside the AI Sorting panel) reusing `DocumentWordbankFilters`, CEFR `A1–C2` priority, optional **Local AI** 1–5 everyday frequency ratings, and optional document occurrence boosts, with Top N (`10/25/50/100/custom`), min tier, and hide-basic-grammar toggles.
- **Manage Database Consolidate Database (Word Banks)**: Always-available studio (`js/manage-database/mdb-consolidate-rules.js`, `mdb-consolidate-engine.js`, `mdb-consolidate-ai.js`, `mdb-consolidate-modal.js`, `css/manage-database-consolidate.css`) accessible from **AI → Consolidate Database** and **Data → Clean & Verify → Consolidate Database** (opens as a 4-mode docked side panel via `SidePanelController`). Combines instant offline detection and optional local AI deep scan to review and apply **Duplicates**, **Homograph Guards** (warns *do not merge* and offers `sense` labels), **US/UK & Spelling Variants**, **Verb Inflections**, **Plurals/Gender/Comparatives**, **Contractions & Abbreviations**, **Derivations** (adj/adv/noun/verb), **Prefixed Antonym Families**, **Phrasal Verbs**, **Translation Matches**, **Root Families**, **Standalone Infinitives** (auto-promoted to Merge when base exists), and **Hygiene Cleanup** (self-refs, array dedupe, symmetric `syn`/`ant` back-links). Always preserves old/secondary forms in `otherForms`, reconciles cross-file `level`/`theme`/`root`, and provides a **1-click Undo Last Apply** snapshot. The Edit Record modal **Infinitive** button (`#btn-form-ai-infinitive`) also archives the previous form in `otherForms`.
- **Parameter-Threshold & Hallucination Warnings (`AiWarningBanner`)**: All AI surfaces (AI Studio, In-Page AI Popover, Lesson/Test/Reference Generators, AI Analytics Reports, Database Autofill, and Learning Tools AI Studio) evaluate the active model's parameter count (`paramsB`) against the task's recommended minimum (`0.5B` for quick brief Q&A, `1.0B` for detailed Studio/Popover, `1.5B+` for structured JSON, generators, and analytics reports). Underpowered models display a non-blocking Light Neobrutalist warning banner with a **Switch Model** button that highlights qualifying models in the SLM Manager, while compliant models show a concise verification reminder.
- Models exported with ONNX IR version above 8 are automatically patched on install for compatibility with the bundled runtime.

---

### Board ↔ Planner: Multi-Slot Lesson Tagging

- **Board → Planner (Multi-Slot Selection)**: Click **Planner** in the Board toolbar (or open **Show all lessons**) to tag a constellation session map (`.cstz`) to **one or several** Planner lessons, tests, or assignments (`plannerEntryIds` in `manifest.json` and `_plannerEntryIds` in `board.json`, while preserving backward-compatible `plannerEntryId` / `_plannerEntryId`). Clicking a lesson row toggles its selection in-place without closing the popover; a **Linked slots** chip summary at the top allows unlinking individual slots with 1 click, and the toolbar button displays a `+N` count badge when multiple slots are linked.
- **Planner → Board (Create, Open, Link Existing, Batch Link & Drag-to-Link)**:
  - Right-click any entry in [Planner](#plannerhtml) (or use the entry edit modal) to **Create / Open in Board**, **Link Existing Board File…** (opening a multi-slot checklist modal to link any saved `.cstz` archive to one or multiple slots at once), or **Unlink Board File**.
  - **Batch Actions**: Select multiple entries in Planner and choose **Apply Board File to Selected** or **Unlink Board File from Selected**.
  - **Drag-and-Drop Board Badge**: Drag a `.board-session-badge` from one Planner slot onto another slot to link the same `.cstz` file to the target slot automatically.
- **Automatic Lesson Competence Propagation**: When a Board `.cstz` file is linked to a Lesson (via the Links & Tags dialog, Planner link, or session metadata), the link system automatically discovers the lesson's curriculum competences and links them directly to the Board `.cstz` file and to any associated Planner timetable event. The Board top bar displays an active `[LESSON: <TITLE>]` badge with 1-click access to Lesson Creator, while the Board competence menu marks inherited tags with `[From Lesson]`.
- **Class Data Import Integration**: Opening **CLASS DATA** in Board automatically detects if the current session is associated with a Planner timetable slot, filtering the class picker to that exact class (with an interactive notice and **[SHOW ALL CLASSES]** toggle). All student rosters, seating plan desk labels, and team assignments automatically resolve internal UUIDs to full student names.

---

### Class Management ↔ Board: Live Sync & Floating Timer

- **Live Draggable Floating Timer**: Timers started in [Class Management](#class-managementhtml) automatically render as a draggable, resizable floating widget on active [Board](#boardhtml) windows.
- **Board Timer Nodes → Class Management**: Timers initiated from Board timer nodes trigger the countdown in the main Class Management window and synchronize live across secondary presentation windows and board mirrors.
- **Presentation Mode**: Classroom updates, active group selections, working mode changes, and score animations stream to Board presentation views in real time.
- **Desktop Annotation Mode (`pages/board-overlay.html`)**: Launch a transparent, always-on-top floating toolbar from Board (**View → Desktop Mode**) to draw, highlight, and erase over any desktop application, with click-through **Desktop** mode and one-click region capture back to Board.
- **Screen Region Capture (`pages/screen-cropper.html`)**: Drag-select any region on your screen (**Insert → Screen Capture** or from the Desktop Overlay) to insert crisp **WebP** image widgets directly onto the active Board page and mirror display.

---

### File Manager → Board: Reopen Saved Sessions & `.cstz` Archives

The [File Manager](#file-managerhtml) **Recent** and **Browse** tabs recognize `.cstz` zipped archives and legacy `.js` session files in `user/mindmaps/`, providing an **Open in Board** button to launch sessions directly into Board. Single-file `.cstz` archives also support clean single-file renaming, moving, and deletion.

---

### Class Plan ↔ Class Management: Shared Seating Plans

Seating arrangements created in [Class Plan](#class-planhtml) are written to `user/config.js` and immediately available in [Class Management](#class-managementhtml) (and vice versa).

---

### Universal Importer & Exporter: Trans-App Data Hub (Board & Document Editor)

[Board](#boardhtml) and [Document Editor](#document-editorhtml) feature the unified **Universal Import & Export** system (`[IMPORT]` / `Universal Import…`), querying, filtering, auto-linking in the CMT Link Graph, and inserting records across all **7 suite data domains (28 sub-sources)**:
- **Learning Content**: 8 distinct databases (Word Banks, Quizzes, Quotes, Dictations, Gap-Fills, Error Banks, Sentence Reordering, Reading Stories).
- **Assessment & Curriculum**: Test Banks, Curriculum Competences, Lesson Phases, Criteria Rubrics, Grading Scale Models, Observation Chips.
- **Class & Rosters**: Master Class Rosters from `class-groups.js` and `user/students.js`, Physical Seating Plans from `user/class-plans/plans.js`, Randomized/Balanced Teams. All student names and plan titles are automatically resolved to clean human-readable names through the unified roster cache instead of raw internal UUIDs.
- **Grade Sheet**: Term Evaluation Overviews (with live dynamic calculation of S1/S2/Annual student averages aggregated from test result files), Test Scores, and Competence Mastery Logs.
- **Participation Tracker**: Session Statistics, Student Anecdotal Notes (with resolved student identities), and Objective Grading Rules.
- **Bookmarks & Universal Links**: Web Bookmarks (`user/bookmarks.json`), Other Board Mindmaps (`user/constellations/`), and Current Board Canvas Elements (Nodes & Notes). Supports importing Netscape HTML bookmark exports from Chrome, Firefox, Safari, and Edge, adding new bookmarks with auto-detected domain and tags, and custom output layouts (Vertical Stack, Grouped Stack in a Container Card, Grid Matrix).
- **Documents (Document Editor & Local Files)**: Lists saved documents in `user/doceditor/` (`.md`, `.markdown`, `.txt`, `.html`, `.htm`) and lets you browse local `.md`, `.txt`, or `.html` files from disk via **Browse Local File…**. In **Board**, documents can be converted on import into **Headings as Nodes** (with optional H1 / H1–H2 / All Headings / Paragraphs filtering and automatic grouping), **Headings as Mindmap Tree** (connected hierarchy via `conCreateEdge`), **Complete Document as Note**, **Sections as Separate Notes**, **Outline as Checklist Note**, or a clickable **Document Link Node**.
- **Multi-Tier Reactive Cascading Filters**: Selecting a Source / File Set dynamically narrows the available Levels to only those present in that file; selecting a Level further narrows the Themes/Categories in cascade, showing accurate item counts per option across all databases, rosters, and test sets.
- **Database-Aware Semantic Field Selector & Live Preview**: Instead of generic title/subtitle options, each of the 28 sub-sources presents tailored attribute choices (e.g. *Word + IPA + Translation* or *Connected Node Pairs* for Vocab; *Question + Correct Answer* or *Full MCQ Card* for Quizzes; *Criterion + Weight* for Rubrics; *Student Score & Percentage* for Grade Sheets) complete with a real-time live preview box.
- **Automatic Link Graph Linking (`[Auto-link in Graph]`)**: Inserting items automatically generates bidirectional URN links (`LinksService.addLink`) connecting the imported records directly to the host document or board session, populating the central link graph in real time with canonical `data-urn` attributes on board nodes.
- **Output Targets**:
  - **On Board Canvas**: Context-aware output layouts tailored to the active database (Interactive **Class Plan Visual Layout Cards** with floor plan previews and 1-click `[Open in Class Plan]` deep links for seating plans; **Interactive Activity Launcher Cards** with direct play and multiplayer quiz triggers for quizzes and games; **Concept/Student Nodes**, **Drag & Drop Staging Tray**, **Mindmap Radial Clusters**, **Sticky Note Checklists**, **Editable Data Tables**, **Vertical Stack**, **Grouped Stack**, and **Grid Matrix** for bookmarks, vocabulary, rosters, grades, and criteria) — with customizable insertion placement directly at the click / cursor position or in the center of the board view.
  - **In Document Editor**: Formatted Markdown Tables, Student Worksheets (MCQ & Fill-in-the-Blank), Task Checklists (`- [ ]`), Callout Blockquotes, and Lesson Phase Timelines.
  - **Direct Multi-Format Exporter**: Standalone file export to HTML (Semantic & Filterable), Print PDF, Markdown (`.md`), CSV, Excel Workbook (`.xlsx`), and Word (`.docx`) adhering to suite export standards with universal export dialogs.




---

### Competence Portfolio ↔ Grade Sheet, Planner, Lesson Creator & Board: Centralized Curriculum Auditing

[Competence Portfolio](#competence-portfoliohtml) unifies pedagogical planning, delivery, and evaluation:
- **Grade Sheet**: Test columns tagged with curriculum competence codes automatically push student marks to calculate evaluated mastery percentages and domain breakdown stats.
- **Planner**: Lessons scheduled with attached curriculum descriptors feed the planned coverage KPIs and the chronological Audit Timeline.
- **Lesson Creator**: Phase-level descriptor tags mark curriculum standards as delivered when lessons are run in Class Management.
- **Board**: Interactive mindmaps can tag curriculum descriptors, tying whiteboard learning directly into the audit progression.
- **Multi-Source Curriculum Filtering**: Filter standards by Subject, Year Level, and Source database / curriculum bank (e.g., custom competence files, CEFR descriptor sets, or converted databases). Dynamic KPIs, domain breakdowns, and matrix tables automatically reflect the chosen curriculum source.

---

### Cross-Database Competence Linking: Automatic Multi-Tool Pairing

Curriculum competences can be linked across distinct databases (e.g. mapping National Curriculum codes to CEFR descriptors or Grammar objectives) in [Manage Database](#manage-databasehtml):
- **Bidirectional Link Registry**: Stored safely in `user/custom-data/competence-links.json` with qualified keys (`dbFile::id`), ensuring zero collisions between different curriculum sets.
- **Smart Prompts in Grade Sheet, Board & Lesson Creator**: When a teacher selects or tags a competence in [Grade Sheet](#grade-sheethtml), [Board](#boardhtml), or [Lesson Creator](#lesson-creatorhtml), a Neobrutalist prompt automatically offers to attach linked companion competences from other databases with 1 click.
- **Auto-Add Preference**: Teachers can toggle *"Don't ask again this session (auto-add linked)"* to automatically link paired standards without interruptions.
- **Portfolio Navigation**: [Competence Portfolio](#competence-portfoliohtml) renders clickable linked competence badges in the detail modal, allowing seamless navigation across related standards and curricula.
- **Competence Detailed Description (per-line visibility)**: Competences in [Manage Database](#manage-databasehtml) have an optional **Detailed Description** field (one item per line; shown as individual bullets in the table and card views). In [Lesson Creator](#lesson-creatorhtml) and [Test Creator](#test-creatorhtml), every line has its own toggle on the competence drawer cards (stored globally in `competence-display-config.json`; the *Customise View* modal can hide the whole list). Clicking a competence chip on a lesson phase or a test exercise/test header opens a popover with the same toggles, so the visible lines can be chosen **individually per phase / per exercise**; only the selected lines are appended to the competence description in exports.

---

### Universal Cross-App Tagging, Linking & Contextual Inheritance Engine

Class Management Tools features a unified, cross-application **Tagging, Linking, and Contextual Inheritance Engine** (`js/shared/links-service.js` & `js/shared/tag-link-modal.js`):
- **Universal Graph Architecture**: Stores bidirectional entity relationships and global `#tags` safely in `user/links-registry.json` using standardized Uniform Resource Names (URNs: `cmt:<type>:<id>#<anchor>`).
- **Deep Planner Integration (`cmt:planner:<entryId>`)**: Connects scheduled slots directly to Board constellation maps (`cmt:board:...`), Grade Sheet evaluations (`cmt:gradesheet:...`), Lesson Plans (`cmt:lesson:...`), Markdown handouts (`cmt:doc:...`), and attached files or PDFs (`cmt:file:...`).
- **Board Session & Node-Level Deep Linking**: Both active Board sessions (`cmt:board:<filename>`) and individual canvas word nodes (`cmt:board-node:<filename>:<nodeId>`) can be linked to lesson plans, handouts, assessments, and universal `#tags`. Nodes display compact plain-text badges (`[PLAN]`, `[DOC]`, `[PDF]`, `[TEST]`, `[#TAG]`) with 1-click navigation.
- **Extract PDF Page to Canvas**: For nodes linked to PDF files, right-clicking offers **Extract Page to Canvas** to immediately select and stamp PDF pages onto the active board canvas.
- **Deep-Link Node Focus & Pulse**: Navigating to a board node from Planner, Document Editor, or another window automatically centers the canvas and triggers a smooth pulse halo.
- **Vocabulary Database Mind Maps & Sync**: Teachers can cluster words from `vocabBank` by category or part of speech into radial mind maps with a central hub node, and sync new brainstormed nodes back to the vocabulary database in 1 click.
- **Contextual Inheritance & Regressive Auto-Linking**: Items automatically inherit defaults and propagate relationships regressively across the entire Suite. When a constellation mindmap is associated with a Planner timeslot, links to the class group, academic year, curriculum level, and associated grade sheets are created automatically. Conversely, linking a class group to a Planner event automatically bridges the associated grade sheets and all active Board constellation sessions.
- **Strict Plain-Text Neobrutalist UI**: A dedicated, reusable modal component (`js/shared/tag-link-modal.js` and `css/tag-link-modal.css`) built with crisp 1.5px–2px solid borders, tactile offset shadows, high-contrast fills, and ultra-compact plain-text badges and capsule buttons (`[OPEN]`, `[UNLINK]`, `[ADD TAG]`, `[ATTACH FILE / PDF]`, `[CLOSE]`) engineered for maximum link overview density.
- **Grouped Link Sorting by Type**: Connected items (`cmt-lm-links-container`) are automatically grouped into clean, compact subheadings (`DOCUMENTS`, `CLASSES & STUDENTS`, `LESSONS & PLANNER`, `BOARD MINDMAPS`, `GRADE SHEETS & EVALUATIONS`, `CURRICULUM & RUBRICS`, `DATABASES & QUESTION BANKS`, `FILES & ATTACHMENTS`) and sorted alphabetically by title within each group.
- **Embedded File Previewer**: PDFs, images, and audio attachments open in a clean in-app previewer with page pagination, audio playback, and an `[OPEN IN DEFAULT APP]` external launcher.
- **Multi-Window Sync**: Communicates across all open windows via `BroadcastChannel('cmt-links-sync')` to update link badges and count indicators in real time at 60fps without full page reloads.
- **Human-Readable Name Resolution & Clean File Linking**: Replaces internal UUIDs for classes and students across all links, candidate pickers, inherited badges (`[INHERITED: CLASS]`), and modals with human-readable titles (e.g. `6ème A`, student names) while automatically excluding Document Editor historical snapshots/version files (`history/...`, `*.vYYYYMMDD-HHMMSS.*`).

---

### Lesson Creator ↔ Board: Interactive Mindmap Export & Merging

Export structured lesson phases, objectives, and pedagogical steps directly into an interactive [Board](#boardhtml) mindmap canvas session (`.cstz`). You can generate a fresh session or non-destructively append the lesson phase cluster into an existing whiteboard constellation.

---

### Lesson Creator ↔ Document Editor: Printable Lesson Plans & Handouts

Export complete lesson outlines with phase breakdowns, time budgets, pedagogical frameworks, and materials directly into formatted Typst, Markdown, or HTML files in [Document Editor](#document-editorhtml) for PDF export and student worksheets.

---

### Universal Exports ↔ Document Editor: One-Click Handout & Document Ingestion

HTML and Markdown exports generated across suite tools — including [Manage Database](#manage-databasehtml), [Test Creator](#test-creatorhtml), [Lesson Creator](#lesson-creatorhtml), [Planner](#plannerhtml), and [Database Converter](#database-converterhtml) — can be dispatched straight into [Document Editor](#document-editorhtml):
- **Editable File Name Prompt**: When choosing an export destination, teachers can edit the suggested file name before saving.
- **Dedicated Destination Card**: Selecting **Document Editor** automatically writes the file directly to the teacher's document library (`user/document-editor/docs/`) and opens it in Document Editor with embedded CSS rules parsed and live Monaco editing active.
- **Universal Completion Modals**: Exports saved to the Print Folder (`user/to-print/`) or custom disk locations also present an **Open with Document Editor** shortcut button in the post-export dialog.

---

### Schedule Maker ↔ Oral Marking: Timetable & Accommodation Transfer

Exam timetables generated in [Schedule Maker](#schedule-makerhtml) — including exact student preparation/exam time slots, room assignments, and SEN extra-time accommodations (+25%, +33%, +50%) — transfer directly into [Oral Marking](#oral-markinghtml) for live assessment.

---

### Oral Marking → Grade Sheet: Automatic Evaluation Slot Sync

Saving grades at the end of an oral exam session automatically registers or updates the oral test entry in [Grade Sheet](#grade-sheethtml) with per-criterion scores, weights, comments, and teacher remarks.

---

### Document Editor ↔ Grade Sheet: Mailposting Batch Student Reports

- **Script Editor (HTML documents)**: a Monaco JavaScript editor in the default-open CSS & Script panel (`{ } CSS / JS`), including a **Quick Script** helper (toggle visibility, toggle CSS class, fade/slide/pulse animations, countdown timer, click message). The script is persisted in the HTML file as a managed `<script data-cmt-inline-script>` block and can be tested with "Run in sandbox" (isolated iframe).
[Document Editor](#document-editorhtml)'s batch Mailposting service pulls student evaluations, grades, class averages, ranking, and attendance metrics directly from Grade Sheet files to generate personalized report cards, letters, or certificates.

---

### Manage Database ↔ Learning Content, Curriculum & Assessment Central Repository

Vocabulary decks (with optional word pictures via upload, drag-and-drop, clipboard paste, or URL), quotes, dictations, grammar sets, and quizzes managed in [Manage Database](#manage-databasehtml) feed directly into [Games](#learning-toolshtml) game modes and instant node generation on the [Board](#boardhtml). Database files can now be organized into real **subfolders** on disk (`js/manage-database/mdb-folders-ui.js`, `css/manage-database-folders.css`) with breadcrumb navigation, drag-and-drop moves, folder/flat view toggle, quick pill search, and sidecar **categorisation metadata** (`user/mdb-catalog-meta.json`, `js/manage-database/mdb-catalog-meta.js`) supporting custom tags, categories, color coding, pins/favorites, language, and CEFR level badges and filters. Main-process IPC (`RECURSIVE_DB_TARGETS` in `electron-main.js` and `js/main/ipc-file-ops.js`) enables recursive listing, reading, renaming, and deleting across all 21 database targets so every connected app automatically discovers and loads files inside subfolders. Manage Database also includes a **Books** library section (`user/custom-data/books`, `js/manage-database/books-manager.js`) to browse, open, and manage imported books, plus an **EPUB Chapter Creator** (`js/manage-database/epub-chapter-creator.js`, `js/manage-database/epub-writer.js`) that splits `.epub` books—either automatically via EPUB TOC/Spine, `Chapter + Number` / standalone number / heading presets, AI-generated natural-language regex (`SlmService`), or manually at the cursor—and writes the updated chapters, OPF spine, and TOC directly back into a copy or the original `.epub` file. Manage Database also includes **Export Playable Games (HTML)** (`js/manage-database/standalone-game-*.js`) to package one or more student-playable offline games (Word Bank games, Quiz, Gap Fill, Find the Error, Order Sentences, Grammar Practice, Quote Analyser, Choose Your Story, Dictation) together with a searchable Study Bank Viewer, 4-language UI switcher, and `localStorage` score tracking into a single mobile- and desktop-friendly `.html` file. In addition, curricular standards, lesson phases, evaluation criteria (with linked competences), scale models, and observation chips directly configure and power [Competence Portfolio](#competence-portfoliohtml), [Lesson Creator](#lesson-creatorhtml), [Grade Sheet](#grade-sheethtml), and [Oral Marking](#oral-markinghtml).

---

### Classroom Server & Remote ↔ Class Management, Board & Quiz

The built-in WebSocket classroom server (`js/server/classroom-server.js`) enables mobile remote control for timers and scoring, live student note submission onto Board, and multiplayer quiz hosting in [Quiz Player](#learning-toolshtml).

---

### Presentation Windows

Five tools support multi-monitor presentation modes:

| Tool | How to Launch | Projected Content |
|---|---|---|
| **Board** | Toolbar → 📽️ Presentation Mode | Clean canvas view with live synchronized note resizing, drawing, and movements, optional laser dot, freeze mode (pauses canvas updates and page switching with an inline toolbar status badge), Always on Top window pinning, Default size reset button, and window position popups |
| **Class Management** | Top Menu → Presentation | Student roster with roles, badges, point animations, independent freeze control, Always on Top window pinning, and Default size reset button |
| **Games** | Game Toolbar → 📽️ Presentation Icon | Student-facing quiz & game screen while teacher control panel remains private |
| **Document Editor** | Nav Bar → Presentation Mode | Live rendered Markdown/KaTeX preview on dark background, updated per keystroke |
| **Oral Marking** | Header → Present | Live candidate countdown screen showing current phase (PREP / EXAM), student name, remaining timer, and color-coded alert state while scoring rubrics and teacher notes remain private |

---

## Tool Reference

### launcher.html

The central entry point for the suite. Opens on app launch and provides quick navigation, upcoming agenda items, and card customization.

#### Key Features
- **Collapsible Tool Sections & Disk Sync**: Organize apps into custom or default categories (*Classroom*, *Students*, *Content*, *System*). Collapse secondary sections into compact bars with tool count pills to keep primary tools front and center. Toggling or reordering sections automatically persists to `user/launcher-config.json` and synchronizes across teacher workstations. Typing in the search bar (`/`) temporarily expands matching collapsed sections.
- **Automatic Post-Sync Live Updates**: Performing a sync (via the header **Sync** button, General Config, remote cloud sync, or background auto-sync) immediately and seamlessly refreshes the Launcher in real-time. Synced configurations (`app-settings.json`, `export-config.json`, `config.js`), card settings/notes (`launcher-config.json`), recent documents and mindmaps, pending to-dos (`todos.json`), upcoming schedule events and tests, tags, and class rosters are reloaded and rendered in place without requiring a window reload.
- **Instant Tool Search (`/` or `Ctrl+K`) & Global Quick Switcher (`Ctrl+K`)**: On the Launcher, typing `/` filters tool cards across all sections (`Enter` launches the top match; `Escape` clears). Across **every** tool window and the Launcher, pressing `Ctrl+K` opens the **Global Quick Switcher** (`js/shared/quick-switcher.js`, auto-loaded by `js/shared/menus.js`), indexing tools, classes and students from `class-groups.js`, recent documents/constellations, and live Dictionary word bank results (selecting a word opens or focuses Dictionary on that entry) with full keyboard navigation and a **right-click context menu** (open file, open with default app, open containing folder, open in Document Editor / Viewer / File Manager, copy path/name/word, and quick tool launchers for students/classes).
- **Window Reorder Helper (`Ctrl+Shift+W`)**: Global Light Neobrutalist modal (`js/shared/window-helper.js`, also accessible from the hamburger menu, Quick Switcher, and Board / Class Management presentation bars) to drag-to-reorder open **Main View** and **Mirrored / Presentation View** windows, toggle each window between **Visible** and **Minimized** (layouts tile visible windows while keeping minimized ones out of the way), snap (**25%–80%** left/right/top/bottom/center), focus, minimize, pin, maximize, move across displays, or tile (**Split** with selectable **50/50**, **30/70**, **70/30**, **20/80**, **80/20**, **25/75**, **75/25** ratios, **Main + Stack**, **Grid**, **Stack**, **Cascade** with configurable **Gap** and target display), swap Main and Mirror displays in one click, save/edit/pin/apply persisted layout presets with per-app Visible/Minimized states (`user/window-presets.json`, saved as **% ratio**), and create **Routines** that detect when a chosen combination of apps is open and offer a non-intrusive one-click prompt to apply the linked preset.
- **View Density Switcher (Compact / Detailed / List) & Card Sizing**: Switch between **Compact** tiles, **Detailed** cards, and single-line **List** rows, adjust card size (`Very Small` / `Small` / `Medium` / `Large`), collapse/expand all sections in one click, and hide unused tool cards from the grid (still searchable via `/` and `Ctrl+K`, or toggled visible via the toolbar eye button).
- **Decluttered Light Neobrutalist Card Styling**: Refined warm neutral canvas (`#f5f5f0`), soft dark charcoal borders (`2px solid #333333`), tactile zero-blur offset shadows (`3px 3px 0 #555555`), and subtle hover-only controls for settings (⚙), tool documentation (**?**), and reordering handles (⠿).
- **Instant Tool Documentation (? Button)**: Hovering over any app card in either Compact or Detailed view reveals a tactile **?** button. Clicking it immediately launches the built-in [How To](#how-tohtml) manual scrolled and highlighted directly to that tool's documentation section.
- **Customizable App Cards & Mirrored Window Defaults**: Hover over any card and click ⚙ to set custom titles, personal notes, accent color swatches, **Hide from launcher**, **Pin to sidebar**, **Reset**, window size (%), and screen position presets. For presentation-capable tools like Board and Class Management, teachers can also configure the **Mirrored / Presentation Window Default Size (%)** and **Position**, which automatically saves to `user/launcher-config.json` (v2) along with all sidebar, calendar, and recent-file preferences.
- **Daily Companion Sidebar (Resizable, Reorderable & Left/Right Dockable)**:
  - **Live Date Indicator & Quick View Tabs**: Top header displays today's live localized date with a 3-way view switcher (`[All]`, `[Agenda]`, `[Library]`), draggable width splitter, and customizable section order/visibility via **More → Customize Launcher** (with JSON export/import/reset).
  - **Upgraded Pinned Items**: Drag-and-drop reordering (plus Move Up/Down & Edit Pin alias/group/color in context menu), `+` Quick-Pin modal supporting classes, tools, external links/URLs, constellations, documents, lessons, tests, schedules, and folders, plus missing-target detection.
  - **Upcoming Events, Live Class Banner & Calendar Viewer**: Includes a **"Happening Now / Next Up"** live countdown card with 1-click **Launch**, an interactive calendar viewer (`Day`, `Week`, `Month`, `Year` with configurable Monday/Sunday start, show/hide weekends, hide completed events today, class color-coding, and class/type filters), `+` inline quick-add event form, and preparedness badges for linked Board constellations, Lesson Plans, and Grade Sheets.
  - **To-do List**: Shows pending tasks from Planner sorted by urgency with inline `+` quick-add, **Overdue & Today** filter toggle, and hover quick-pin.
  - **Recent Docs & Files**: Configurable multi-source feed (Board constellations, Document Editor, Lesson Plans, Tests, Oral Schedules, Reference Books, Grade Sheets) with type filter dropdown, grouping (`None` / `Date` / `Type`), hover quick-pin button, and item count selector (1–20).
- **Consolidated Top Header Navbar**:
  - **Primary Action Buttons**: Direct, prominent buttons for **Sync** (one-click data folder synchronization), **Links** (Unit & Tag Explorer and Student Academic Dossiers), and **Panel** (toggle Daily Companion sidebar).
  - **⋯ More Dropdown Menu**: Consolidates secondary utilities into a tactile Neobrutalist popover menu:
    - **Customize Launcher**: Opens the unified Launcher customization modal for sidebar layout, calendar, recent files, and layout export/import/reset.
    - **Setup Wizard**: Launches [Setup Wizard](#setup-wizardhtml) with a live progress badge (`X/7`), guiding the user across the 7 essential classroom setup pillars.
    - **Config**: Opens [General Config](#general-confightml) in its own dedicated window.
    - **Shortcuts**: Displays the suite keyboard shortcuts helper modal.
    - **How To**: Opens built-in documentation with direct *Reveal Folder* disk links.
    - **Tour**: Triggers an interactive step-by-step onboarding guide.
    - **About**: Opens the application credits and version modal.
- **Header Actions**:
  - **Links / Unit & Tag Explorer**: One-click modal (`#unitExplorerModal`) with sub-tabs for **Tags & Units Explorer** and dedicated **Student Academic Dossiers**:
    - **Tags & Units Explorer**: Aggregates all documents, lessons, mindmaps, tests, planner slots, grade evaluations, and student 360° dossiers tagged under any unit or theme (e.g. `#unit-3`, `#revision`, `#oral-exam`) with category tabs (`[ALL]`, `[DOCS]`, `[LESSONS]`, `[MINDMAPS]`, `[TESTS]`, `[PLANNER]`, `[GRADES]`, `[360° DOSSIER]`).
    - **Student Academic Dossiers**: Direct suite-wide student explorer featuring class filtering dropdown (`All Classes` / individual groups), live search, multi-criteria sorting (Name, Class, GPA, Evaluations), live GPA badges, 4-metric KPI grid (evaluations, competences, lessons, mindmaps & docs), recent test scores, and 1-click `[Open 360° Dossier]`, `[Export Studio]`, `[Grade Sheet]`, and `[Links & Tags]` action buttons.
- **First-Launch Onboarding Wizard**: Automatically appears on first launch if no data directory is configured. Offers instant interface language selection (FR, EN, DE, IT), data directory selection (custom directory/USB/cloud sync vs. recommended local default), interactive tour launch, and direct how-to guide access.
- **Crash Recovery & Session Restoration**: Reopens on app startup even when recovering from an unexpected exit or crash, ensuring uninterrupted access to launcher navigation alongside all restored tool windows.

---

### setup-wizard.html

Interactive 7-step classroom setup checklist and onboarding wizard accessible anytime from the Launcher **More** dropdown menu (with real-time progress pill badge `X/7`) or displayed automatically on first application launch.

#### Features
- **7-Pillar Setup Checklist**:
  1. **App Language & Storage**: Set interface language (EN, FR, DE, IT) and local workspace directory.
  2. **Class Groups & Rosters**: Quick-add class names and student rosters directly to master `class-groups.js`, with instant link to Group Editor and CSV/Excel import tool.
  3. **Semester Dates & Holidays**: Set academic year and Semester 1 & 2 start/end dates, automatically propagated across Planner and Grade Sheet.
  4. **Weekly Timetable & Period Hours**: Choose period bell schedule presets (45-min, 50-min, 60-min) with direct access to Planner.
  5. **Grading Scales & Rubrics**: Select active grading scale systems (Swiss 1–6, French 0–20, US A–F, or percentage) with link to Grade Sheet.
  6. **Observation Chips & Roles**: Pre-configure standard behavioral and participation observation chips and helper roles.
  7. **Classroom Layout & Seating Plan**: Set initial desk configurations (Rows/Grid, U-Shape, or Pods) with instant link to Seating Plan.
- **Dual-Mode Workflow**: Each step offers an inline quick-save panel for immediate configuration plus a dedicated guide pane with an **Open Full Tool** button.
- **Automatic Status Detection & Manual Overrides**: Dynamically scans user data files to auto-detect completed configurations while allowing manual completion toggle buttons.
- **1-Click "Load Sample School Data"**: Immediately seeds sample classes (Class 9A, 10B), students, semester schedules, periods, grading scales, and chips for testing.
- **Live Progress Tracking**: Visual progress bar with completion percentage and dynamic launcher badge (`Setup Wizard (X/7)`).
- **Startup Controls**: Includes "Remind Me Later" (defers to next launch) and "Don't show this wizard on startup" checkbox.

---

### general-config.html

Centralized settings page organized into **four dedicated tabs** for intuitive navigation.

```
┌──────────────────────────────────────────────────────────┐
│  General Config                                          │
├───────────────┬──────────────────────────────────────────┤
│ General       │  App Identity · Language · PDF · Startup │
│ Storage & Sync│  Data Location · Backup · Sync · Cloud   │
│ Remote Server │  Remote Classroom Server & Secret        │
│ App Notes     │  Per-App Personal Notes Accordion        │
└───────────────┴──────────────────────────────────────────┘
```

#### 1. General Tab (`data-tab="general"`)

- **App Identity**: Customize the global **App Title** (displayed in launcher headers and window title bars) and configure the **Teacher's Name**, which automatically persists to `user/app-settings.json` (with legacy `user/config.js` fallback) and injects into document and report export footers across the suite (Lesson Creator, Weekly Planner, Class Plan, Class Management, Schedule Maker, Participation Tracker, Grade Sheet, and Test Creator).
- **Language**: Select interface language (**English 🇬🇧**, **Français 🇫🇷**, **Deutsch 🇩🇪**, **Italiano 🇮🇹**). Updates menus, UI strings, help text, and default translation columns in [Games](#learning-toolshtml).
- **PDF Export Settings**:
  - **Page Size**: Select default paper format (**A4**, **Letter**, **A5**, **Legal**, **A3**).
  - **Margin Space**: Define page margins using standard CSS margin syntax (e.g., `16mm 14mm` or `15mm`).
  - **Page Orientation**: Choose default layout orientation (**Portrait** or **Landscape**). Applied automatically across all suite export operations (Planner, Grade Sheet, Participation Tracker, Schedule Maker, Class Plan, Board, Lesson Creator, Test Creator, Administrative Groups, Manage Database, Document Editor).
- **Export CSS & Themes**: Choose a default export stylesheet from **CSS Studio** (built-in or custom) and click **Apply to All Exports** to apply it suite-wide (also available directly inside CSS Studio), or configure **Per-App Export CSS** overrides for individual tools (synced with each tool's export style selector and persisted in `user/export-config.json`).
- **Export Root Folders**: Create, edit, and remove custom quick-save root folders under `user/` (modeled after `user/to-print/`, stored in `user/export-config.json` alongside PDF export defaults, with automatic fallback from legacy `user/config.js`). Custom export roots are also creatable directly inside export destination dialogs, manageable in **File Manager**, indexed in **Quick Switcher** (`Ctrl+K`), and filterable in **PDF Viewer -> Search App PDFs**.
- **Startup & Launch**:
  - **Apps to open at startup**: Select tools to auto-launch when the app starts.
  - **Window arrangement**: Choose layout mode:
    - *Separate*: Opens each app in its own window.
    - *Maximized*: Opens apps full-screen.
    - *Split screen*: Opens two apps side-by-side via the shared Window Reorder Helper layout engine (`js/main/ipc-windows.js`). Includes dropdown selection for Left/Right windows, a width split ratio slider (20%–80%), and configurable **Gap** (`0px`, `8px`, `16px`).
    - *Saved layout*: Choose any layout preset saved in **Window Reorder Helper** (`Ctrl+Shift+W`), preview its window slots, test/apply it immediately, or open Window Reorder Helper to manage presets. On startup, the launcher applies the selected preset via `WindowHelper.applyPreset(..., { openMissing: true })`.
  - **Restore previous session windows on launch**: Toggle (`restoreSessionOnLaunch`, on by default) controlling whether closing the app with open tools restores those windows on next launch. Turning it off ensures your configured **Startup & Launch** layout/preset always runs on normal launch while still recovering after crashes.
  - **Show features in development**: Master toggle (`showDevFeatures`, off by default) with granular include/exclude checkboxes (`devFeatures` via `js/shared/dev-features.js`) to selectively enable/disable beta tools (**FTP / FTPS Sync**, **Google Drive Sync**, **WebDAV Sync**, **Phone Remote**, **Student Input Note**, **Multiplayer Quiz Host**) and AI features in development (**Board**, **Document Editor**, **Grade Sheet**, **Participation Tracker**, **Lesson Creator**, **Test Creator**, **Reference Builder**, and **CSS Studio AI CSS Generator**).

#### 2. Storage & Sync Tab (`data-tab="storage"`)

- **Offline Speech & Language AI Models**:
  - **Speech Recognition Models (Whisper AI)**: Manage, 1-click download, and switch offline transcription models (*Whisper Tiny Quantized*, *Whisper Base*, *Whisper Small*) for Board audio transcription, oral exam evaluation, and live dictation.
  - **Small Language Models (SLM AI)**: Manage, 1-click download, and switch local offline language models (*SmolLM2 360M Ultra Fast*, *Qwen 2.5 0.5B Fast*, *Qwen 2.5 1.5B Balanced*, *Qwen 1.8B Deep*) used for Mind Mapping / AI Studio in Board and smart Autofill / Batch Autofill in Manage Database.
  - **Text-to-Speech Voices (Piper Neural TTS)**: Hybrid offline-first speech synthesis (`js/shared/tts-service.js`, `js/main/piper-tts-host.js`, `js/main/ipc-tts.js`) with 1-click Piper runtime (`user/tools/piper/`) and EN/FR/DE/IT neural voice downloads (`user/models/tts/`) plus automatic Web Speech API fallback. Integrated into **General Config**, **Board** (nodes, notes, word cards, word detail), **Learning Tools**, **Manage Database**, **Document Editor** (Read Aloud & `.wav` export), and **AI Studio** (Answer Read Aloud & dedicated Text-to-Speech Studio tab with `.wav` export).
- **Data Location**:
  - Displays current data directory path.
  - Buttons for **Change folder…**, **Reset to default**, **Check for Updates**, **Open Crash Logs**, and **Open Audit Console** (with an optional **Start Audit Mode on launch** toggle).
  - **Audit Console (`audit-console.html`)**: Separate live diagnostic window (also accessible via **View → Open Audit Console** or **Quick Switcher `Ctrl+K`**) that streams verbose Main process logs, Renderer `console.*` & uncaught errors, IPC invocations/timings, `BroadcastChannel` sync events, file I/O operations, and Classroom Server logs in real time with level/source/regex filtering, payload inspection, pause/pin controls, `.txt`/`.json` export, a **System Info** button (inspecting CPU, RAM, GPU, disk space, and local AI/TTS binary status compared against SLM/LLM, Whisper, and Piper TTS requirements), a **Free Memory** button (purging idle SLM, Whisper, Quick Dictionary workers, and renderer/session caches while skipping active tasks), and a **Resource & Spike Tracer** tracking live/peak CPU %, RAM, and event-loop lag with automatic spike-to-event correlation and remediation hints.
  - **Migrate Files Wizard**: Automatically copies existing user files when switching data locations.
- **Local Backup**: Select target directory and backup format (*Folder*, *ZIP Archive (.zip)*, or *TAR.GZ Archive (.tar.gz)*), then click **Backup Now**.
- **Local Sync**: Configure target sync directory (cloud folder, USB, network drive), monitor real-time accessibility status (`Accessible` / `Not accessible`), enable **Keep target up to date automatically**, configure **Check location and offer to sync on startup** (with interactive confirmation banner or automatic background sync upon app launch), enable **Prompt to sync when this USB drive is plugged in** (writes a `.cmt-sync-marker.json` marker in the sync folder so the USB drive is recognized across Windows, macOS, and Linux even if its drive letter or mount point changes, showing a cross-window prompt banner), reset baseline, trigger manual **Sync Now**, or inspect/clear the **Sync Log** (`sync-log.json`, recording saved, deleted, archived, and errored files per sync run).
- **Minimizable Sync & Backup Progress Modal**: During manual, cloud, startup, USB, or scheduled sync/backup runs, a progress modal opens with a **Minimize** option that collapses it into a floating corner popover (`SyncBackupModal` in `js/shared/sync-backup-modal.js`), letting you continue working in the app and restore details or review conflicts at any time.
- **Cloud & Server Sync (Dev)**:
  - **WebDAV Sync**: Compatible with kDrive, Nextcloud, ownCloud. Server URL, username, app password, remote path, interval sync, and two-way bidirectional sync with conflict resolution.
  - **FTP / FTPS Sync (beta)**: Configure Host, Port, Credentials, Remote Path, FTPS security toggle, auto-sync intervals (5 to 60 minutes), and two-way bidirectional sync with conflict resolution.
  - **Google Drive Sync (beta)**: OAuth 2.0 Client ID & Secret configuration, Google login authentication, selective folder sync, and two-way bidirectional sync with conflict resolution.
- **Backup Files Manager**: Open modal to browse, inspect, and batch delete saved backup files.
- **Year-End & Term Archiving**: Launch the Batch Archiving Wizard to package and archive time-related data (Planner entries, Grade evaluations, Participation logs, Mindmaps, Schedules, and Print queues) with automatic safety snapshots while preserving student UUIDs and app settings.
- **Reset App**: Safety wizard to permanently erase selected app data folders. Requires typing `ERASE` to confirm and offers a compulsory backup ZIP creation first.

#### 3. Remote Server Tab (`data-tab="remote"`)

- **Remote Classroom Server**: Configure central **Server URL** (e.g., `https://classroom.example.com`) and **Host Secret**.
- Automatically utilized by mobile integration features: [Phone Remote (beta)](#phone-remote-beta), [Multiplayer Quiz Host (beta)](#multiplayer-quiz-beta), and [Student Input Note (beta)](#student-input-note-beta).

#### 4. App Notes Tab (`data-tab="notes"`)

- **Per-app Notes**: Interactive accordion containing personal notes for each tool in the suite. Notes entered here sync with the note panels on Launcher tool cards.

---

### group-editor.html

Master roster and class group editor. Serves as the single source of truth for student records and display preferences.

#### Features
- **Active Context**: Set the current school year, term (S1/S2), and start/end dates.
- **Planner Terms**: Manage semester start/end dates and school holiday periods directly.
- **Group Management**: Create S1/S2 groups, edit rosters, set student levels, and toggle **SEN** (Special Educational Needs) flags.
- **Student Display Name Formatting**: Configure student name display styles suite-wide (*First Last*, *Last First*, *First only*, *Last only*) and assign custom nicknames/preferred names per student.
- **Student Roster & UUIDs**: Student data is stored cleanly in `user/students.js`. UUID keys preserve historical links when students or groups are renamed.
- **Archiving**: Archive single groups or entire terms to hide them from active tools without deleting historical session data.

---

### import-tool.html

Wizard for bulk-importing structured data or copying media files into managed workspace folders.

#### Supported Import Types
- **Structured Data (CSV / XLSX / JSON / PDF)**: Students, Class Groups, Word Banks, Quizzes, Gap-Fill, Quotes, Error Correction, Dictation, Grammar, Sentences, Story.
- **Visual PDF Table Mapper (`pdf-table-mapper.js`)**: When importing a PDF in Step 2 (or via the direct PDF import modal in `administrative-groups.html`), click **Map Table Visually** to render the PDF page and interactively adjust the crop box, vertical column dividers, header line (first row / draggable header line / none), and optional manual row dividers with a live extraction preview across a selectable page range (with repeated-header skipping).
- **Document-to-Wordbank Extraction (EPUB / PDF / TXT / MD)**: Convert books, articles, and markdown/text files directly into Word Bank `.js` files with word occurrence counts (`occurrences`), document percentages (`percentage`), rank percentiles (`percentile`), and extracted example sentences, either via the column-mapping wizard or the dedicated **Document → Wordbank Wizard**.
- **AI Data Processing (`aiImportStudio` Development Feature)**: Optional offline local-SLM assistant shared across **Import Wizard** (`import-tool.html`), **Data Studio Converter** (`database-converter.html`), and **Administrative Group Imports** (`administrative-groups.html`). Enable it under **General Config → Developer & Beta Features**. Supports **AI Extract from Text / Doc**, **AI Smart Map**, **AI Clean & Enrich** (with before/after diff review), and **AI Duplicate Check** (fuzzy pre-filter + local SLM advisor).
- **File Copy**: Sounds (`.mp3`, `.wav`, `.ogg`, `.m4a`) → `user/custom-data/sounds/`; Documents (`.html`, `.md`, `.txt`) → `user/document-editor/docs/`; Books (`.epub`, `.html`, `.pdf`, `.txt`) → `user/custom-data/books/`.

<details>
<summary><strong>Wizard Steps & Custom Values</strong></summary>

1. **Destination**: Pick target data type and group options.
2. **File Selection**: Drag-and-drop `.csv`, `.xlsx`, `.xls`, or `.json`.
3. **Column Mapping**: Match source headers to destination fields. Includes **— Manually input value —** to inject static values across all imported rows.
4. **Preview & Conflict Resolution**: Per-row decisions (*Skip*, *Overwrite*, *Import as new*).
5. **Done**: Execution summary.
</details>

---

### database-converter.html

Comprehensive offline-first **Database & Table Converter** enabling seamless bidirectional conversions between spreadsheets, database dumps, JSON, and Class Management Suite internal schemas.

#### Key Features & Supported Formats
- **Ingestion & Parsing**:
  - Drag-and-drop or file picker for `.xlsx`, `.xls`, `.ods`, `.csv`, `.tsv`, `.json`, `.jsonl`, `.sql`, `.xml`, `.html`, `.md`.
  - Paste raw text mode with intelligent format auto-detection.
  - Multi-sheet workbook switcher for Excel and ODS files.
  - Header row selection (Auto-detect, Row 1, Row 2, or No header).
- **Interactive Data Studio**:
  - Live search filter across all records.
  - Paginated high-speed data table (15, 25, 50, 100 rows per page) ensuring 60fps responsiveness.
  - Zero-horizontal-scroll density switcher: "Fit (No Scroll)" (wrap text), "Truncate" (single-line with hover tooltips), or "Scrollable" mode.
  - Layout toggle: Split View (50/50 Data & Output Studios) vs. Full Width View (stacked 100% canvas) with automatic full-width switching for tables with >6 columns.
  - Schema mapping: reorder columns, rename output headers, toggle column inclusion, cast types (Text, Number, Boolean, Date, JSON), and apply text transforms (Trim, UPPERCASE, lowercase, Title Case).
  - **Premade Model Preset Bar & Dual Output Header Adjuster**:
    - Pick any CMT model preset directly inside Schema Editor (*Grade Sheet Criteria*, *Competence Bank*, *Class Roster*, *Vocabulary Bank*, *Quiz Questions*, *Admin Groups*).
    - Under **Output Header**, easily choose from a dropdown of expected target fields (e.g., `code`, `title`, `category` for Competences; `name`, `maxPoints`, `minPoints` for Grade Sheet) or type a custom header.
    - Automatic data type synchronization and instant field status feedback (`(Selected)`, `(Used)`).
    - One-click **Auto-Match** to align matching aliases and **Reset Headers** to restore source names.
- **Universal Target Formats**:
  - **CSV / TSV**: Delimiter options (`,`, `;`, `\t`, `|`), quote escaping, UTF-8 BOM toggle for native Excel compatibility.
  - **Excel (.xlsx) / OpenDocument (.ods)**: Formatted workbooks with styled headers via SheetJS.
  - **JSON / JSONL**: Array of Objects, 2D Arrays, or Keyed Dictionary formats with 2-space, 4-space, or minified output.
  - **SQL**: Dialect support (SQLite, PostgreSQL, MySQL) with optional `CREATE TABLE` DDL and batch `INSERT INTO` statements.
  - **XML**: Customizable `<root>` and `<record>` tags.
  - **HTML Table**: Semantic table markup with embedded Neobrutalist styling.
  - **Markdown Table**: GitHub-flavored markdown tables for notes and document editing.
- **Class Management Suite App Formats & Interactive Field Mapping Matrix**:
  - **Grade Sheet Criteria**: Evaluation criteria schema with grade scales, points, and descriptors compatible with [Grade Sheet](#grade-sheethtml).
  - **Competence Bank**: Curriculum standards/competence bank with code, title, domain, level, descriptors compatible with [Competence Portfolio](#competence-portfoliohtml) and [Lesson Creator](#lesson-creatorhtml).
  - **Class Rosters & Students**: `class-groups.js` compatible roster format with UUIDs, first/last names, SEN flags, and class groups compatible with [Group Editor](#group-editorhtml).
  - **Vocabulary / Word Bank**: Multilingual vocabulary database (word, definitions, translations, POS, level) compatible with [Manage Database](#manage-databasehtml) & [Games](#learning-toolshtml).
  - **Quiz Question Bank**: Structured multiple-choice questions compatible with [Manage Database](#manage-databasehtml) and multiplayer quiz tools.
  - **Administrative Groups**: Student cohort mapping compatible with [Administrative Groups](#administrative-groupshtml).
  - **Interactive Field Mapping Matrix**: Dedicated panel showing required and optional fields with `<select>` source column pickers, status badges (`✓ Mapped`, `⚠ Required`, `Optional`), and two-way real-time synchronization with the Schema Editor.
- **Export Standards & Actions**:
  - Live syntax/code preview with instant character and line count badges.
  - 1-click **Copy Converted Output** to system clipboard with toast feedback.
  - Universal export modal (`showExportSuccessPopup`) with one-click **Open File**, **Open Folder**, and **Open with Document Editor** (for `.html` and `.md`).

---

### media-converter.html

Offline-first **Media Studio** featuring a startup activity wizard (**Convert Files**, **Edit Files**, **Create Files**), batch media conversion, Movie Maker timeline editing, an **Audio Recorder**, and a **Video Recorder** capable of capturing any open Class Management Tools window.

#### Key Features & Architecture
- **Startup Wizard (`js/media-studio/studio-wizard.js`)**: Guides teachers on launch to pick **Convert Files**, **Edit Files**, or **Create Files** (Audio Recorder or Video Recorder), with an optional "Do not show on startup" preference.
- **Audio Recorder (`js/media-studio/audio-recorder.js`)**: Microphone input selector, live VU meter and waveform canvas, pause/resume, WAV/WebM saving, and 1-click Send to Converter or Timeline Editor.
- **Video Recorder (`js/media-studio/video-recorder.js`)**: Captures any open Class Management Tools window (Board, Presentation, Planner, etc.) via direct `WebContents` compositor capture (`app:get-app-windows` / `wc:<id>`), as well as full screens or external windows via `desktopCapturer`, with optional microphone narration, pause/resume, and 1-click Send to Converter or Timeline Editor.
- **Streamlined Exercise Cards**: Every block card shares one compact header (grip, type, title, points, **Settings**, and a more-actions menu for move/duplicate/delete). Options and export Style live in a single collapsed Settings panel, and one floating formatting toolbar follows the focused title or instructions field.
- **Hybrid Engine Architecture (Approach E)**:
  - **Tier 1 (Built-in Web Engine — <500 KB build footprint)**: Pure Web Audio API + PCM WAV encoding + LameJS MP3 encoding + Canvas-to-WebP generator. Converts speech, music, and waveforms directly in-browser/Electron without external dependencies.
  - **Tier 2 (Native FFmpeg Engine)**: Automatically discovers system FFmpeg or prebuilt binary in `user/tools/ffmpeg/` to unlock hardware-accelerated video encoding (H.264/HEVC/VP9), instant lossless cuts (`-c copy`), and two-pass EBU R128 volume normalization.
- **One-Click Teacher Presets**:
  - *Classroom Video (720p MP4)*: Universal projector and screen resolution.
  - *Oral Exam / Speech (128k MP3)*: Compact audio format optimized for student speeches.
  - *Extract Audio (WAV)*: Instant audio track extraction from video clips.
  - *LMS Small File (<25MB MP4)*: Highly compressed format for school portal uploads.
  - *Slow Listening (0.85x MP3)*: Pitch-preserving speed adjustment for language learners.
  - *Voice Normalizer & Boost*: Dual-pass loudness leveling to clarify quiet student voices.
  - *Animated WebP Loop*: Lightweight video-to-WebP diagram loop converter.
- **Visual WaveSurfer Timeline & Trimming**:
  - Interactive dual-handle waveform region scrubber for millisecond-accurate clip trimming.
  - Lossless stream copy (`-c copy`) for instant sub-second cutting.
- **Video & Sound Editor (Simple Windows Movie Maker Style)**:
  - *Dual-Mode Architecture*: Seamless toggle between **Batch Converter** and **Video & Sound Editor (Movie Maker)** in the header.
  - *Windows Movie Maker Ribbon Toolbar*: Cleanly grouped tools: Media (`+ Add Clip`), Edit (`✂ Split Here`, `⇥ Set Start`, `⇤ Set End`, `🗑 Delete Clip`), Transitions & Audio (`Fade In`, `Fade Out`, `Speed: 0.75x–1.5x`), and Save (`💾 Save Edited File`).
  - *Crystal-Clear "Split Here" Workflow*:
    - Scrub the video or waveform with frame-stepping controls (`-1s`, `-0.1s (1 frame)`, `+0.1s (1 frame)`, `+1s`).
    - Dedicated prominent **✂ Split Here (S)** buttons both in the ribbon and directly below the preview monitor transport bar.
    - Helpful instruction banner clarifying: *"Move the playhead or scrub the video to where you want to cut, then click 'Split Here' (or press S)."*
    - Automatically cuts the active clip into Part 1 and Part 2 with smart part naming.
  - *Storyboard Sequence Strip*:
    - Filmstrip cards with sprocket perforations, index numbers, trim range span (`00:00.00 → 00:15.30`), and duration badges.
    - Direct in-card actions: `[✂ Split Here]`, `[💾 Save Clip]`, `[◀ Move Earlier]`, `[▶ Move Later]`, and `[✕ Remove]`.
    - Interactive **Transition Slots** between adjacent cards (click to cycle: Cut / 0.5s / 1.0s / 2.0s crossfade).
  - *Super-Convenient "Save Movie / Save Edited File" Modal*:
    - **Export Scope Selection**: Save *All clips merged (Full Movie)* or *Selected clip only* (ideal when saving a single split part!).
    - **Movie Maker 1-Click Quality Profiles**:
      - ⭐️ *Classroom Standard (720p HD MP4)* — Universal playback on laptops & beamers.
      - 🎬 *High Definition (1080p Full HD MP4)* — Highest visual quality for archiving.
      - 📧 *Small LMS / Email (<25MB 480p MP4)* — Lightweight compression for school portals.
      - 🎵 *Audio Only (MP3 192k)* — Clean speech/podcast track extraction.
      - ⚡️ *Instant Lossless Cut* — Fast stream-copy without re-encoding (finishes in seconds!).
    - **Smart Intelligent Filenaming**: Prepopulates names based on the loaded media (e.g. `lesson_edited.mp4` or `lesson_part2.mp4`) instead of arbitrary timestamp strings.
    - **Save Location Convenience**: One-click save to the same folder as the original file or custom directory picker.
  - *Keyboard Shortcuts*: <kbd>Space</kbd> (Play/Pause), <kbd>S</kbd> (Split Here), <kbd>I</kbd> (Set Start Point), <kbd>O</kbd> (Set End Point), <kbd>Delete</kbd> (Delete Clip), <kbd>Ctrl+S</kbd> (Save Movie), <kbd>Left</kbd>/<kbd>Right</kbd> (Step time).
- **Destination Selection Dialog & Output Routing**:
  - Prompts before conversion (single files and batch queues) to select the output destination:
    - *Same Folder as Original Media*: Saves alongside the input file in its source directory.
    - *Print Folder (`user/to-print`)*: Saves directly into the suite's local print directory.
    - *Choose Other Folder*: Opens the OS folder picker for custom drives/folders.
    - *In-place Rename*: Allows modifying the output filename before conversion starts while preserving correct format extensions.
- **Universal Export Integration**:
  - Export success popup with **Open File**, **Open Folder**, and **Close** actions.

---

### dictionary.html

Offline-first **Dictionary** designed for instantaneous, sub-millisecond keyword lookup through vocabulary databases and word banks stored in `user/custom-data/wordbanks/`.

#### Key Features & Architecture
- **Dedicated Background Worker Thread (`js/workers/dictionary-worker.js`)**:
  - Word bank parsing (JSON-compatible array extraction with VM sandbox fallback) and memory indexing run fully off the main thread, keeping the Electron shell and UI completely non-blocking.
  - Slim entry extraction holds only essential display attributes in memory (`word`, `ipa`, `pos`, `level`, `theme`, `definition`, `examples`, `synonyms`, `antonyms`, `forms`).
- **Tiered Search Scope Options**:
  - *Word only (fastest)*: Scans normalized prefix and substring matches on headwords.
  - *Word + other forms*: Extends search to plural, conjugated, and derived grammatical forms.
  - *Word + forms + synonyms/antonyms*: Extends search to lexical equivalents and opposites.
  - *Everything (definitions & examples)*: Full-text semantic search through definitions and contextual classroom examples.
- **Dynamic Word Bank Filter & Memory Pruning**:
  - Built-in multi-select word bank popover allows toggling individual dictionaries on/off.
  - Deselected databases are instantly unloaded and pruned from memory in the worker thread.
- **Suite-Wide Companion Lookup**: Receives instant search queries from [Document Editor](#document-editorhtml) and [PDF Viewer](#pdf-viewerhtml) via `BroadcastChannel` and Electron IPC. Reuses existing windows to avoid desktop clutter, bringing the dictionary to the foreground and searching words immediately without reloads.
- **Light Neobrutalist UI & 60fps Micro-DOM Performance**:
  - Fixed-size in-place DOM pool with node recycling prevents costly `innerHTML` teardowns.
  - Event delegation on result lists with keyboard navigation (<kbd>↑</kbd>/<kbd>↓</kbd> browse, <kbd>Enter</kbd> expand, <kbd>Esc</kbd> clear/close, <kbd>Ctrl+K</kbd> / <kbd>Ctrl+F</kbd> search focus).
  - Cross-bank deduplication collapses identical entries across overlapping core and comprehensive databases.
  - Levenshtein-distance fuzzy "Did you mean:" suggestions for mistyped searches.
  - Cross-window deep linking from **Board** (`board.html`) via `BroadcastChannel` and URL query parameters (`?q=word`) for instantaneous word lookups from node and sticky note right-click context menus.

---

### test-creator.html

Comprehensive **Test & Exam Authoring Studio** featuring 11 modular question types, dynamic variant matrix assignment (Group A / Group B), seating plan integration, Grade Sheet evaluation sync, and customizable PDF/DOCX/HTML/Markdown exports.

#### Key Features & Architecture
- **Continuous Document Deck Split-View Studio**:
  - Replaces top-heavy metadata panels and modal-trapped print previews with a unified, high-productivity split layout:
    - **Left Pane (Modular Building Blocks Deck)**: Collapsible, reorderable cards managing the entire assessment structure in-place with status pill badges:
      1. *Header & Materials*: Quick options for student details checkboxes (Name, Class, Date, Teacher, Duration, Points Box, Grade Box), allowed materials preset chips, general instructions input, scope, duration, and 1-click **Advanced…** button launching the 4-tab Header Customizer (`Ctrl+H`).
      2. *Competences & Objectives*: Linked curriculum standards with print toggles, description checkboxes, flow placement (`📍 Place in Exam Flow`), and quick Resource Drawer browsing.
      3. *Assessment Criteria & Rubrics*: Attached evaluation rubrics with max point badges, rubric print options, column visibility toggles, separate page printing with Portrait or Landscape A4 page orientation, and question-flow placement.
      4. *Grading Scale & Conversion*: Grade scale selector, dynamic score conversion intervals, and print toggles.
      5. *Exam Exercises & Questions*: Drag-and-drop question cards, bottom quick-add bar, and styling controls across all 11 question types.
    - **Center Splitter**: Smooth draggable resizer with persistent column width ratio (`localStorage`).
    - **Right Pane (Live A4 Print Preview Studio)**: Continuous, real-time A4 print preview updating seamlessly as questions and options are edited (debounced), complete with a top utility bar featuring:
      - **Teacher Key Toggle**: Instant answer key and solution display switch.
      - **Group A / B Variant Switcher**: Instant variant sheet preview.
      - **Export Stylesheet Selector**: Live in-place selection across all foundation models (*Light Neobrutalist*, *Modern Minimalist*, *Classic Academic*, *Plain / Eco (Black & White)*, and *Dyslexic & ADHD Friendly*) with dynamic auto-discovery of custom `.css` stylesheets dropped into `user/export-css/`.
      - **Margin Selector**: Normal (15mm), Narrow (10mm), and Wide (25mm).
      - **Zoom Controls**: Fit to view, 100% scale, and 75% compact view.
      - **1-Click Print/PDF & Export Buttons**: Fast access to PDF generation and universal multi-format export.
    - **Slide-Out Resource Drawer (`Ctrl+B`)**: Clean flyout overlay providing instant access to custom exercise banks, vocabulary decks, criteria, competences, and grading scales without disrupting the document flow.
- **Streamlined Exam Header & Allowed Materials Customiser (`Ctrl+H`)**:
  - Click the **Advanced…** / **Customise Header…** button or press `Ctrl+H` to open a compact single-view customiser with:
    - **Header Style Preset & Templates**: Choose *Boxed*, *Minimal*, or *Banner* layout presets, or load/save reusable header templates.
    - **Visible Elements**: Toggle visibility of *Exam Title*, *Subtitle / Dept*, *Student Name*, *Class / Group*, *Date*, *Teacher*, *Duration*, *Points / Grade Box*, *Scope / Topic*, *Materials Allowed*, *Variant Badge*, *Grading Scale*, *Competences*, *Assessment Criteria*, and *Instructions Notice*.
    - **Allowed Materials Picker**: Quick-toggle preset chips, add custom materials, and choose *Inline List* or *Pill Badges* display.
    - **Element Order & Live Preview**: Reorder header sections and metadata fields with ▲ Up / ▼ Down buttons and inspect the live preview.
- **Simplified Global & Per-Exercise Stylesheet Customisation**:
  - **Overall Test Stylesheet**: Configure *Theme / Stylesheet*, *Font Size* (Small / Standard / Large), *Spacing Density* (Compact / Standard / Relaxed), *Page Margins* (Narrow / Normal / Wide presets), and *Line Numbering* (On / Off).
  - **Individual Exercise Overrides**: Optionally override *Font Size*, *Spacing Density*, *Card Border* (Academic Classic / Neobrutalist / Minimal / Borderless), and *Line Numbering* (Inherit / On / Off) per exercise.
- **Standalone & Inline Line Blocks (`section_lines` & `ex.lineBlocks`)**:
  - **Outside Exercises (Section Block)**: Insert a standalone **Line Block** anywhere between exercises (just like a Custom Block) with an optional header/prompt, customizable line count (1–40), line style (*Solid*, *Dashed*, *Dotted*, *Grid*), spacing (*Compact*, *Standard*, *Wide*), line numbers toggle, and page break option.
  - **Inside Exercises**: Click **+ Add Line Block** inside any exercise card to attach one or more customizable line blocks at the top or bottom of that exercise, with reordering and per-block settings.
- **Universal Rich Text Formatting & Input Styling (`**`, `__`, safe HTML, Markdown & WYSIWYG Subitems)**:
  - **Every input, textarea, and subitem card** across Test Creator—including test titles, instructions, prompts, options, sentence starters, hints, rubrics, reading passages, clues, footnotes, and header guidelines—supports rich formatting via markdown (`**bold**`, `__bold__`, `*italic*`, `_italic_`, `~~strike~~`, `^sup^`, `~sub~`, `==mark==`, `` `code` ``) and safe HTML tags (`<b>`, `<strong>`, `<i>`, `<em>`, `<u>`, `<ins>`, `<s>`, `<del>`, `<sub>`, `<sup>`, `<mark>`, `<small>`, `<span>`, `<font>`, `<br>`, `<code>`, `<p>`, `<div>`, `<blockquote>`, `<pre>`, `<hr>`, `<h1>`–`<h6>`, `<ul>`, `<ol>`, `<li>`, `<table>`, `<tr>`, `<th>`, `<td>`, `<a>`).
  - **Simplified Exercise Subitem Cards with Integrated WYSIWYG Editor**: All multi-item exercise subitem cards (`exercise-subitem-card` across Cloze, MCQ, Open Questions, Composition, Picture Descriptions, and Reading Comprehension) feature a streamlined, uncluttered Light Neobrutalist card layout with:
    - **Header Row**: Item index badge, points input, duplicate button, reorder buttons (▲ Up / ▼ Down), and delete button.
    - **Integrated WYSIWYG Editor**: Rich text editor (`contenteditable`) accepting visual editing, typed/pasted Markdown, and raw HTML formatting in-place without needing duplicate preview strips. Includes quick buttons for Bold (**B**), Italic (*I*), Underline (<u>U</u>), Strikethrough (<s>S</s>), Superscript (x²), Subscript (x₂), Inline Code (`</>`), Highlight (<mark style="background:#fef08a;">M</mark>), Gap-fill Blank insertion (`[ + ] + Blank`), and a 1-click **`</> Code / MD`** toggle to view/edit raw Markdown or HTML source.
    - **Unified Settings Strip**: Compact single-row configuration for answer format, guide lines, sentence starters, guidance notes, and teacher answer keys.
  - **Floating Rich Text Toolbar**: Automatically appears when selecting text or focusing inputs, offering instant formatting buttons (**B**, *I*, <u>U</u>, <s>S</s>, x², x₂, Highlight, and color highlights).
  - **Universal Input Shortcuts**: Press `Ctrl+B` (bold), `Ctrl+I` (italic), or `Ctrl+U` (underline) inside any text input or textarea to instantly wrap or toggle formatting around the selection.
- **Universal Sub-Item & Component Reordering (▲ Up / ▼ Down)**:
  - **All 11 Exercise Types**: Every multi-item exercise card features interactive Move Up (▲) and Move Down (▼) buttons on each question or task item—including Cloze sentences/passages, MCQ questions, Open Questions, Composition tasks, Rubrics, Matching pairs, Sentence transformations, Translation sentences, Picture prompts, Table rows, Odd-one-out items, and Reading Comprehension sub-questions. Reorder items smoothly without copy-pasting.
  - **Composition Modular Question Components**: Granularly toggle ON/OFF and reorder pedagogical sections (*Genre Badge*, *Prompt & Sentence Starters*, *Draft / Brainstorming Box*, *Writing Lines*, *Proofreading Checklist*, *Marking Rubric*) in any sequence using the unified Question Components panel (`tc-subopts-panel`) in the Composition options drawer. Each component features an inclusion checkbox, position reordering arrows (▲ / ▼), included/removed status pill badges, and embedded contextual controls (rough work dimensions, proofreading checklist items, writing line ruling & spacing, and genre selector).
- **Multi-Unit Measurement System (`pt`, `px`, `cm`, `mm`, `em`)**:
  - Modifiable dimensions support multiple CSS units across the application: Title & Subtitle font sizes, Essay line spacing / height, Essay line stroke thickness, and Draft / Brainstorming box height. Inputs pair a numerical value with an instant unit selector.
- **Open Saved Test Picker (`Ctrl+O`), File Browser & Seamless Persistence**:
  - Press `Ctrl+O`, click **Open** in the main toolbar, or select **Open Test…** / **Browse File…** from the File menu to launch the Saved Tests Picker modal. Filter saved assessments by title, subject, class, or topic with instant exercise count and point badges, one-click loading, and safe deletion.
  - Teachers can also load any external or shared JSON test file from disk using the **Browse File…** button.
  - Active tests automatically persist across page refreshes and can be launched directly via URL parameters (`?file=` or `?testId=`), with seamless fallback across desktop files (`user/tests/`) and local storage.
- **11 Modular Exercise Types with Per-Card Collapsible Options**:
  - Every exercise card includes a collapsible **Options** drawer providing granular pedagogical and layout customisations:
    - **Cloze / Gap Fill**: Blank styles (`solid underline`, `boxed fill-in`, `character-length dots`), first-letter scaffolding hints (`p_____`), extra distractor words pool, and alphabetical or random word bank ordering.
    - **Multiple Choice (MCQ)**: Layout arrangements (`2-column grid`, `1-column stack`, `inline row`), marker styles (`letters A–D`, `checkbox [ ]`, `circle ( )`, `numbers`), and option shuffling on print/export.
    - **Open Question**: Ruled notebook lines, dotted lines, squared math grid, framed boxes, sentence starter prefixes (`"Because..."`), response length guidance, and fully configurable line numbering (toggle numbering on/off, format: `1`, `1.`, `1)`, `(1)`, `L1`, Roman numerals `i`/`I`, alphabet letters `a`/`A`; custom font size, line color picker, distance to line gap, interval frequency e.g. every 2 or 5 lines, bold/italic).
    - **Composition / Essay**: Pre-set format & genre badges (*Argumentative Essay*, *Formal Letter*, *News Article*, *Personal Narrative*, *Review*, *Dialogue*), min/max word targets, fully customizable essay writing lines (adjustable line spacing / height, line type: *solid*, *dashed*, *dotted*, stroke thickness, and granular line numbering customization with format, font size, color, distance/gap, interval step, and start number), multi-unit rough work / draft brainstorming area, student proofreading checklists with customizable container appearance (background tint, padding, border style), criteria rubrics with dedicated Layout & Appearance customizer (display format: *matrix*, *table*, *compact*, *badges*, *list*; container background tints: *soft green*, *crisp white*, *ivory cream*, *warm amber*, *subtle gray*, *transparent*; container padding: *compact*, *standard*, *spacious*; container border styles: *solid*, *neobrutalist with offset shadow*, *double rule*, *dashed*, *minimal*, *borderless*; custom heading; descriptors toggle; and interactive live preview modal with 1-click reset), and modular component reordering.
    - **Exercise Evaluation Rubric, Competence & Grading Scale Table Layout, Column Toggles & Separate Page Orientation**: Any exercise with attached criteria rubrics, Criteria Section Block (`section_criteria`), Competence Section Block (`section_competences`), Grading Scale Section Block (`section_grading_scale`), or test-wide header components features in-card Options controls and dedicated **Layout & Appearance** modals (`tcRubricLayoutModal`, `tcCompLayoutModal`, & `tcScaleLayoutModal`) providing full customization:
      - **Display Formats**: Matrix grid, Summary table, Compact summary (pills/chips), Badges, Inline grades row, and Bullet list.
      - **Granular Table Column Visibility Toggles**: Individually show or hide columns in Criteria tables (*Criterion Name*, *Grade / Level Scale*, *Descriptors & Comments*, *Max Points*, *Score Box*, *Feedback & Comments*), Competence tables (*Code / Ref*, *Objective / Title*, *Descriptors & Criteria*, *Level Badge*, *Mastery / Score Box*, *Feedback & Comments*), and Grading Scale tables (*Grade / Mark*, *Threshold (%)*, *Required Score (pts)*, *Evaluation / Notes*).
      - **Separate Page & Page Layout Orientation (Portrait / Landscape)**: Print any Criteria rubric, Competence table, or Grading Scale on its own dedicated page with independent **Portrait (A4 Vertical)** or **Landscape (A4 Horizontal)** orientation via CSS named `@page` rules (`portrait-page` / `landscape-page`).
      - **Container Styling & Live Preview**: 6 container background tints (Default Amber, Pure White, Soft Ivory, Subtle Gray, Transparent, etc.), 3 padding levels (Compact, Standard, Spacious), 6 border styles (Solid, Neobrutalist with offset shadow, Double Rule, Dashed, Minimal, None), custom heading titles, and interactive real-time preview with 1-click reset.
    - **Matching**: Presentation formats (`letter boxes`, `connecting dots ●—●`, `2-column response table`), customizable column headers, and distractor items in Column B.
    - **Sentence Transformation**: Cambridge-style word count constraint banners (*"Use between 2 and 5 words"*), contractions note, and capital block vs inline bracketed keywords.
    - **Translation**: Direction indicator badges (*"English → French"*), per-sentence vocabulary clues/hints, ruling formats, and configurable line numbering formatting.
    - **Picture Description**: Side-by-side (`image left 40%`, `prompt & lines right 60%`) or stacked layouts, image sizing (`small 120px`, `medium 180px`, `large 250px`), target vocabulary pool chips, document/figure caption labeling, and line numbering styling.
    - **Table Completion**: Full grid, zebra-striped, or minimal scientific/academic border styles, cell text alignment, and word bank pool for missing cells.
    - **Odd One Out**: Task modes (`circle & justify`, `circle only`, `cross out`) and display styles (`rounded pill badges` vs `slash-separated`).
    - **Reading Comprehension**: Two-column newspaper format or full-width passage layout, vocabulary footnotes/glossary, customizable passage line numbering and interval frequency, and per-subquestion custom line allocations, line numbering, and question types (`short answer`, `True/False + line citation justification`).
- **Safe Database Auto-Save Workflow**:
  - Newly added exercises have "Save to Database" toggled **OFF by default** to prevent cluttering the central exercise database with drafts.
  - Toggling "Save to Database" **ON** on any exercise immediately saves it to the custom database with instant confirmation toast notifications.
- **Resource Drawer with Multi-Filter Wordbank, Criteria, Competence Bank & Grading Scales**:
  - Live access to curriculum competences, evaluation criteria rubrics, custom exercise databases, rich vocabulary wordbanks, and grading scale banks.
  - **Full Competence Bank Subsystem & Description Printing**:
    - **Multi-Level Filtering & Dynamic Hierarchy**: Filter curriculum standards by Subject (synced automatically with test subject/class), Year Level, Category, and Subcategory (populated dynamically based on subject and parent category).
    - **Full-Text Search & Keyword Highlighting**: Real-time search across competence codes, titles, descriptions, categories, subcategories, tags, comments, and sample tasks with `<mark class="search-highlight">` matches.
    - **Customise View Modal (`Customise View`)**: Switch between *Detailed (Full)*, *Compact (Summary)*, and *Minimal (Code & Title)* presets, and granularly toggle field visibility (Code, Title, Description, Level/Tier badge, Category tags, Keywords & tags, Comments/sample tasks, Action buttons). Preferences persist in `user/competence-display-config.json` with web storage fallback.
    - **Sorting & Direct Tool Links**: Sort competences by Code (A–Z), Title (A–Z), or Level/Tier. One-click buttons to open the central Database (`manage-database.html`) or import standards via CSV/JSON (`import-tool.html`).
    - **Dual Tagging & Drag-and-Drop Workflow**: Attach competences either to the entire exam (test-wide), to specific exercises, or to modular Competence Section Blocks (`section_competences`). Clicking *+ Browse Competences* on a section card automatically focuses that block in the Resource Drawer, and dragging competence cards directly onto a section block assigns them exclusively to that section without polluting the test-wide header collections.
    - **Active Test Competences Bar & Print Options**: An interactive workspace bar displays linked competences with quick-removal chips, a **Print on Exam Sheet** checkbox, and an **Include Descriptions** toggle. When enabled, full competence descriptors render on the exam paper in the chosen format (*Evaluation Table*, *Badges*, or *Bulleted List*) configured in the Header Customizer (`Ctrl+H`).
  - **Assessment Criteria Subsystem, Unified Block Parity & Full Rubric Matrix Grid**:
    - **Dynamic Criteria Bank**: Pull evaluation criteria rubrics from custom criteria databases (`user/custom-data/criteria/`, target `customCriteria`), built-in criteria (`correction-criteria.js`), or define custom rubrics.
    - **Unified Schema & Block Parity**: Criteria section blocks (`section_criteria`) share identical architectural parity with curriculum competence blocks (`criteria` schema array), preserving full multi-level descriptor comments (`comments[grade]`), point scales (`grades`), colors, weights, and minimum scores without point inflation or data loss.
    - **Universal Exercise Rubric Rendering**: Every exercise type across all 11 question models (Cloze, MCQ, Open Questions, Composition, Matching, Sentence Transformation, Translation, Picture Description, Table Completion, Odd One Out, Reading Comprehension) renders rubric criteria tables when criteria are attached.
    - **Full Rubric Matrix Grid (`matrix`)**: The default display mode for criteria renders a complete rubric matrix grid detailing what every grade/level means (columns for 6, 5, 4, 3, 2, 1 with level descriptor texts), individual Score boxes, and a Teacher Feedback/Appreciation column. By default, level column headers display clean level values without unwanted hardcoded descriptors (such as "Excellent" or "Satisfactory"); teachers can customize custom subtitles (e.g. Mastery, Developing, or letter grades) per level or leave them blank directly in the **Rubric Layout & Appearance Customizer Modal**. Unified aggregation gathers both test-wide criteria and exercise-specific rubrics with clear provenance tags.
    - **Interactive Rubric Matrix Modal (👁 Matrix)**: Dedicated preview modal opened from the criteria bar, criteria section blocks, or individual exercise tags allowing teachers to inspect the full multi-level descriptor matrix at any time.
    - **Active Test Criteria Bar & Print Options**: An interactive teal status bar surfaces attached criteria with level count badges (`[6 lvls]`), a **Print on Exam Sheet** toggle, an **Include Descriptions** toggle, a **👁 View Rubric Matrix** launcher, and a **📍 Place in Exam Flow** toggle.
  - Multi-criteria filtering for wordbanks: search input, theme, keyword, CEFR level (A1–C2), source file, letter (A–Z), and part of speech / type.
  - Badges displaying part of speech, difficulty level, theme, and source origin.
  - **Interactive Drawer Item Modal**: Clicking any vocabulary item card (`drawer-item-card`) opens a Neobrutalist inspection popup allowing teachers to inspect phonetic transcription (IPA), definitions, and translations. Teachers can copy individual elements or all details to the clipboard, insert them directly into the currently active exercise field/cursor position, append them as new exercise items into a selected exercise card, or create a brand new exercise from the item.
- **Grading Scale Models & Score Conversion Tables (Custom Scales & Resource Drawer Tab 5)**:
  - **Dynamic Scale Bank Loading**: Browse and load grading scale models dynamically from custom databases (`user/custom-data/scales/`, target `customScales`), user models (`user/grade-scale-models.js`), and built-in scales (French 0–20, Percentage 0–100%, Swiss/German 1–6, US Letter A–F, UK Honours).
  - **Dual Attachment & Movable Section Blocks**: Attach any scale model either to the entire exam (test-wide) or to specific exercises with dedicated `+ Grading Scale` buttons, or insert a standalone **Grading Scale Section Block** (`section_grading_scale`) anywhere in the document flow.
  - **Active Test Grading Scale Bar**: An interactive amber workspace bar displays active scale name, model system, dynamic score conversion intervals calculated from the exam's total points (e.g. `Grade 6: 27–30 pts (≥90%)`), an instant "Print on Exam Sheet" toggle, a **🎨 Layout & Appearance** launcher, and a removal button.
  - **Flexible Display Modes**: Select between full **Table / Grid** (`table`), **Inline Grades** (`inline` e.g. `6 = 27 pts (≥90%) · 5.5 = 25 pts`), **Compact Summary** (`compact` chips/pill badges), and **Header Metadata** (`inline_meta`).
  - **Granular Column Visibility Toggles**: Customise the columns displayed in the score conversion table: *Grade / Mark*, *Threshold (%)*, *Required Score (pts)*, and *Evaluation / Notes*.
  - **Header Customizer Integration & Layout Customizer Modal (`tcScaleLayoutModal`)**: Access dedicated layout controls from the active scale bar, Header Customizer (`Ctrl+H`), or section block card. Configure container background tints (Default Amber, Pure White, Soft Ivory, Slate Gray, Transparent), padding (Compact, Standard, Spacious), border styles (Solid, Neobrutalist with offset shadow, Double Rule, Dashed, Minimal, None), separate page printing with Portrait/Landscape orientation, and live preview with 1-click reset.
  - **High-Fidelity Exports & Grade Sheet**: Conversion tables, inline rows, and compact chips render consistently across Print / PDF Preview, standalone HTML exports, Word Document (.docx), LibreOffice Writer (.odt), and Markdown exports. Seamlessly passes `scaleBank` and `scaleModel` when registering evaluations directly into [Grade Sheet](#grade-sheethtml).
- **Pedagogical Test Models & Reusable Test Templates**:
  - Choose from curated built-in test templates (*Grammar & Vocabulary Test*, *Standard Reading Comprehension*, *General Midterm Exam*, *Short Quiz / Quick Check*, *Literature Essay Exam*) or save any authored test as a custom template (`File → Save as Template…`).
  - Built-in Template Picker modal (`File → Test Templates & Models…` or toolbar **Templates** button) with search filtering, tabbed filtering (*All*, *Built-in Models*, *My Custom Templates*), exercise type chips breakdown, duration, points, and 1-click test instantiation with fresh UUID generation.
  - 1-click JSON template export and import across teacher workstations. Custom templates persist safely to `user/custom-test-templates.json` with web `localStorage` fallback.
- **Reusable Header & Materials Templates**:
  - Header Customizer modal (`Ctrl+H`) features a header template dropdown bar populated with curated built-in templates (*Standard Academic Exam*, *Modern Neobrutalist Assessment*, *Reading Comprehension Header*, *Quick Diagnostic Quiz*, *Formal End-of-Term Examination*) and user custom header configurations.
  - 1-click **Save as Template…** prompts for a name and saves the active header configuration, allowed materials pool, and materials typography to `user/custom-header-templates.json`.
  - 1-click **Apply Template** applies the configuration and updates all fields and live previews instantaneously. Custom header templates can be deleted at any time with confirmation.
- **Configurable Page Margins for PDF & Print**:
  - Set page margins directly in the Print Preview toolbar (`Normal (15mm)`, `Narrow (10mm)`, `Wide (25mm)`, or `Custom…`).
  - Detailed per-margin numeric inputs (Top, Right, Bottom, Left in mm) with instant preset switching buttons in the Style Customisation modal (`🎨 Style`).
  - Pixel-perfect consistency between on-screen PDF preview and physical/exported PDF via CSS `@page { size: A4 portrait; margin: ... }` and Electron's Chromium print settings (`preferCSSPageSize: true`, `marginsType: 1`).
- **Export Customisation & Semantic HTML Architecture (`export-standards` skill)**:
  - Global styling controls for base font size (`9pt`–`16pt`), line spacing/height (`1.2`–`2.4`), exercise card padding (`8px`–`24px`), and rich writing line numbering.
  - **Granular Writing Line Numbering Subsystem**: Number lines before student writing areas (Open Questions, Composition essays, Translations, Picture Description) and reading passages with rich formatting:
    - *Format styles*: Standard numbers (`1, 2, 3`), with periods (`1., 2., 3.`), with closing parenthesis (`1), 2), 3)`), enclosed parentheses (`(1), (2), (3)`), prefix 'L' (`L1, L2, L3`), prefix 'Line' (`Line 1, Line 2`), lowercase or uppercase Roman numerals (`i, ii, iii` / `I, II, III`), and lowercase or uppercase letters (`a, b, c` / `A, B, C`).
    - *Appearance & Typography*: Multi-unit font size (`6pt`–`14pt`), custom text color picker + hex input, distance to line gap (`4px`–`32px`), font weight (bold/normal), and italic styling.
    - *Cadence & Numbering Offset*: Interval frequency (number every line, every 2nd line, every 5th line, or every 10th line) and customizable starting line number offset.
    - *Live Interactive Sample Preview*: Both the Global Style modal and per-exercise override modal display a real-time 3-line sample preview reflecting active styling instantaneously.
  - Dedicated per-exercise override modal (`🎨 Style`) and bulk matrix table with "Apply Global Settings to All" option, plus per-exercise option drawer quick toggles (`Inherit Global`, `Enabled`, `Disabled`).
  - **Stylesheet Theme Selection & Automatic Persistence**: Choose between 3 dedicated visual themes (*Academic Classic*, *Modern Neobrutalist*, or *Dyslexic Friendly*) directly from the Print/PDF Preview toolbar, the Export Formatting & Styling modal (`Style`), or the Exam Export dialog. The chosen theme automatically persists with the test document (`test.exportStyle.theme` / `test.stylesheetTheme`) and is remembered in local preferences across sessions as the teacher's default style for future tests.
  - Strict compliance with `export-standards`: HTML exports utilize clean semantic CSS classes and an embedded `<style>` block in `<head>` without repetitive inline styles, ensuring clean document structures, easy styling overrides, and seamless ingestion into Document Editor.
- **Full Multi-Language Localization across Exports & Live Print Preview (`en`, `fr`, `de`, `it`)**:
  - All test export formats (**Printable PDF**, standalone **HTML**, **DOCX**, LibreOffice Writer **.odt**, **Markdown**, and **Personalized Batch Class Copies**) as well as the **Live A4 Print Preview** dynamically adapt to the application's active language (`en`, `fr`, `de`, `it`).
  - **Header & Scoring Labels**: When left on default or customized, exam labels (Student Name, Class/Group, Date, Teacher, Duration, Materials Allowed, Scope/Topic, Points/Score Box, Grading Scale, Competences, Criteria, and Instructions & Guidelines) automatically localize.
  - **Standard Materials & Scale Presets**: Allowed material presets (*Pen & Pencil only*, *Bilingual Dictionary Allowed*, *Monolingual Dictionary Allowed*, *Scientific Calculator Allowed*, *Basic Calculator Allowed*, *Formula Sheet Provided*, *Open Book / Notes Allowed*, *Draft Paper Provided*, *No Electronic Devices Allowed*) and grading scale model names render in the selected language.
  - **All 11 Question Types & Section Blocks**: Words banks, gap-fill cues, multiple choice question fallbacks, sentence starters, composition genre badges, writing line numbering prefixes (*Line*), proofreading checklists, matching connectors, transformation notes, translation directions/hints, picture descriptions, table completion banks, intruder prompts, reading comprehension glossaries, True/False keys, and evaluation rubrics render cleanly in the target language.
  - **Live Preview Language Synchronisation**: Changing the application language in the Launcher, General Config, or any tool header immediately broadcasts a language change event (`cmt_lang_channel`), updating the Live A4 Print Preview in real time without requiring a manual refresh.
- **Exact Rendition Print Preview, Live Browser Preview & Export Circuit**:
  - High-fidelity PDF.js print preview matching Document Editor's exact rendition using Electron's native `Desktop.printPdf({ previewOnly: true })` and high DPR canvas rendering.
  - **Live Exam Browser Preview Modal (matching Lesson Creator)**: Click **Preview in Browser** in the Export modal to inspect the fully rendered exam document in an interactive modal iframe with live stylesheets, print layout, and colors. Includes one-click buttons to **Open in System Browser**, **Print**, and directly trigger **Export**.
  - Direct PDF export via `Desktop.printPdf`.
  - Universal export modal (`showExportSuccessPopup`) with **Open File**, **Open Folder**, and **Open with Document Editor** (for `.html` and `.md` exports).
- **Cross-Tool Linking & Contextual Inheritance (Graph Engine & Universal Modal)**:
  - **Class Group Context Inheritance**: Selecting a class in Test Creator automatically inherits its configured criteria rubric (preselected in Criteria Drawer with `[INHERITED: Class]` badge) and default grading scale model (preselected with `[INHERITED: Class]` badge).
  - **Class Objectives Banner & 1-Click Attachment**: The Competences Drawer surfaces all curriculum standards and target competences defined for the class with an instant `[ATTACH CLASS OBJECTIVES]` button to tag them test-wide or to the active exercise.
  - **Lesson Plan Ingestion (`[PULL VOCAB / EXERCISES FROM LESSON]`)**: Pulls vocabulary, key concepts, and phase objectives from any saved lesson plan in `user/lessons/` to automatically generate Cloze/Gap-fill, Matching, and Open Comprehension exercises while registering a bidirectional link (`cmt:test:...` ↔ `cmt:lesson:...`).
  - **1-Click Export to Document Editor (`[EXPORT TO DOC EDITOR]`)**: Formats and exports the exam directly to `user/document-editor/docs/` with semantic CSS classes and stylesheet, registering the link (`cmt:test:...` ↔ `cmt:doc:...`) and launching Document Editor instantaneously for live typographic editing.
  - **Revision Mindmap Generator (`[GENERATE REVISION MINDMAP]`)**: Synthesizes test exercises, prompts, and points into a branching constellation node graph saved to `user/constellations/`, bidirectionally linked (`cmt:test:...` ↔ `cmt:board:...`), with 1-click launch into [Board](#boardhtml).
  - **Exercise-Level Competence Graph**: Exercises linked to curriculum competences automatically maintain granular links in `LinksService` (`cmt:test:<file>#<exId>` ↔ `cmt:competence:<codeId>`), feeding student mastery calculations in [Competence Portfolio](#competence-portfoliohtml).

---

### planner.html

Lesson, assessment, and holiday scheduling tool with export capabilities.

#### Key Features
- **Multi-View Calendar (`List | Day | Week | Month | Year`)**:
  - **List**: Chronological week-by-week agenda with collapsible weeks and inline due to-dos.
  - **Day**: Focused single-day hourly timeline with an all-day strip for holidays, untimed entries, and due to-dos.
  - **Week**: Focused single-week timetable grid with an all-day/holiday/to-do header row and optional weekend columns.
  - **Month**: Full-month calendar grid with compact entry chips, holiday highlights, due to-do badges, and click-to-drill-down to Day view.
  - **Year**: 12-month overview with daily activity/test/to-do/holiday indicators and click-to-drill-down to Month or Day view.
  - **Period Navigation**: `Prev` / `Today` / `Next` controls in Day, Week, Month, and Year views.
- **Granular Display Toggles (`Display ▾`)**: Independently toggle **Entry Elements** (Time range, Class pill, Type badges, Topic, Linked badges, Detail fields, Custom fields) and **Calendar Layers** (Empty scheduled slots, Global holidays, Calendar feed events, Due to-dos, Show weekends).
- **Term Management**: Create terms, define weekly schedules, and flag holidays as well as exam sessions / no-regular-class date ranges.
- **Class Schedules**: Color-coded classes with lesson slot auto-population.
- **Entries & Reminders**: Lesson, Test, and Assignment entries. Configurable pre-start and end-of-lesson reminder alerts.
- **Universal Tagging & Linking Engine Integration (`cmt:planner:<entryId>`)**:
  - **Neobrutalist Card Badges**: Scheduled slots render real-time plain-text badges without emojis or icons:
    - `[DOC: DocumentName]`: 1-click launch into Document Editor.
    - `[FILE: FileName]`: 1-click open of attached PDFs, handouts, or audio in the default system viewer.
    - `[BOARD: MapName]`: 1-click launch of Board centered on the attached session or mindmap node.
    - `[TEST: TestName]`: 1-click launch of Grade Sheet evaluation or Test Creator assessment.
    - `[LESSON: LessonPlan]`: 1-click launch of Lesson Creator.
    - `[LINKS: N]`: Count badge for additional linked suite resources.
    - `[#tags]`: Color-coded topic and unit tags (e.g. `#unit-3`, `#revision`, `#oral-exam`).
  - **Entry Modal & Card Action Triggers**: Manage tags and links from the entry modal footer (`[LINKS & TAGS]`) or directly on slot cards using the plain-text `[L]` action button.
  - **Right-Click Context Menu**: Instant access to `Links & Tags…`, `Open Linked Document`, and `Open Attached File`.
  - **In-Place Reactive Sync**: Graph updates across other windows update badges smoothly in real time without refreshing the agenda or table DOM.
  - **Deep-Linking Routing**: Launch Planner directly with `?entryId=<id>` (and optional `&openLinks=1`) to automatically navigate to the target week/date, scroll to and highlight the slot card, and open the Link modal.
  - **Grade Sheet Test Sync**: Linking a test in Planner automatically registers and establishes bidirectional graph edges with [Grade Sheet](#grade-sheethtml).
- **Linked Board Files**: Right-click any entry to generate or open an attached [Board](#boardhtml) constellation map (`.cstz`).
- **Weeks Navigation Drawer**: Collapsible left sidebar displaying all weeks in the active term with auto-dimming of past weeks and smooth scrolling.
- **To-do Drawer & Multi-Class Tasks**: Integrated task drawer synced with `user/todos.json`, the central link graph engine (`LinksService`), and Launcher sidebar. Supports linking multiple classes per task with interactive tactile toggle chips, due dates, custom reminders, subtasks, 12x12 SVG link headers with descriptor subtext, and automatic bi-directional graph synchronization connecting tasks (`cmt:todo:...`) to Planner entries (`cmt:slot:...`), Board mindmaps (`cmt:board:...`), Grade Sheets (`cmt:gradesheet:...`), and Class groups (`cmt:class:...`).
- **Export Options**: Export schedule to **ICS**, **PDF**, **CSV**, **HTML Table**, or **DOCX** with universal export modals providing direct **Open File**, **Open Folder**, and **Open with Document Editor** (for HTML) actions.

---

### class-plan.html

Interactive desk layout designer for classroom seating charts.

#### Features
- **Layout Engines**:
  - **Grid**: Standard rows × columns matrix.
  - **U-Shape**: Front row with side arms.
  - **Pods**: Clusters of desks arranged across a room grid.
- **Drag-and-Drop Editor**: Seat assignment, student swapping, and **🎲 Random** shuffle.
- **Export Formats**: Print A4 seating plan, export to CSV, XLSX, DOCX, or HTML.
- **Sync**: Auto-saved to `user/config.js` for immediate access in [Class Management](#class-managementhtml).

---

### schedule-maker.html

Oral exam scheduler with timing optimization and SEN accommodations.

#### Features
- **Flexible Student Sorting**: Sort candidates initially or re-sort on the fly by **First name**, **Last name**, **Custom name**, or **Random** order, alongside manual drag-and-drop reordering.
- **Create Several Schedules (Multi-Date Splitting)**: Toggle **Create several schedules** in Session Configuration to split a class seamlessly across two or more exam dates, start times, and rooms. Filter by date tab, click **Split Evenly**, or use the inline date-assignment pills on each student row to move candidates between dates, with independent timetable calculation and multi-schedule export across PDF, HTML, DOCX, CSV, XLSX, and ODS.
- **Cross-Tool Linking (Planner, Grade Sheet & Oral Marking)**: Link a schedule directly to **Planner** test entries (creating/syncing per-session entries or attaching to existing ones), link to a **Grade Sheet** test slot (which **Oral Marking** automatically inherits when grading), or launch **Oral Marking** in one click with the active schedule/session pre-loaded.
- **Timing Model**: Calculates prep and exam overlap so one student prepares while another presents.
- **SEN Accommodations**: Applies custom preparation durations for SEN-flagged students automatically.
- **Breaks**: Auto-places breaks across exam blocks.
- **Groups/Teams (Manual & Automatic)**: For interaction-based oral exams, multiple students can be grouped into a single shared time slot. Use **+ Add Group** to manually select students, or click **⚡ Auto-Group** to divide students automatically by number of groups or students per group, with random or alphabetical assignment, customizable group prefixes, and live group size breakdown previews. The group appears as a single row in the schedule table showing all members' names and the shared prep/exam timing. Groups can be ungrouped back to individual student rows at any time.
- **Customizable Export Options & Profiles**: When exporting to PDF, CSV, XLSX, DOCX, or HTML, an Export Options modal lets teachers customize exactly what is included:
  - **Quick Presets**: 1-click switcher between **Examiner Copy** (all details, SEN badges, prep start times, breaks, gap waiting notices, header info, and footer summary) and **Student Noticeboard** (privacy-safe: hides SEN flags and examiner waiting warnings while keeping slot times and breaks clean).
  - **Granular Toggles**: Selectively enable/disable slot numbers (`#`), SEN badges, prep start times, exam end times, break rows, examiner gap warnings, header information box, and footer duration summary. Settings persist in `localStorage` across sessions.
- **Output**: Export schedule to print, PDF, CSV, XLSX, DOCX, or HTML with universal completion popups (Open File, Open Folder, Open with Document Editor), or save for loading in [Oral Marking](#oral-markinghtml).

---

### oral-marking.html

Live oral exam evaluation tool that streams to secondary displays and writes directly to Grade Sheet.

#### Features
- **Live Timers**: Prep countdown, exam countdown, 2-minute flashing warning, and **Finish Exam** early controls.
- **Criteria Scoring**: Real-time scoring using criteria from `correction-criteria.js` with comment fields per criterion.
- **Presenter View**: Opens a clean second-screen window projecting the student name, current phase, and countdown timer.
- **Grade Sheet Integration**: Saves oral exam scores directly into [Grade Sheet](#grade-sheethtml) as a new test column upon session completion.

---

### file-manager.html

Data file manager with built-in search, rename, move, and synchronization features.

#### Tabs & Capabilities
- **Recent Tab**: Filter constellation map archives (`.cstz`), legacy sessions (`.js`), PDFs, images, and audio. Reopen maps in Board with one click. Rows display compact Neobrutalist tag badges (`#tag`), clicking which switches directly to the **Tags & Units** tab pre-filtered to that tag.
- **Browse Tab**: Deep folder navigation across `user/` subdirectories. Supports multi-select (Ctrl/Shift+click), drag-and-drop moving, inline renaming, folder creation, and sidebar folder pinning. Single-file `.cstz` archives are treated as standalone atomic documents. Files with associated tags display clickable tag badges for immediate inspection.
- **Student Dossiers Tab**: Dedicated academic hub displaying complete student profiles with live GPA/average badges, evaluation counts, competence mastery, scheduled lessons, and 1-click **360° Dossier** inspection and **Export Studio** (PDF & HTML report cards). Includes quick class filtering, live search, and sorting (Name, Class, GPA).
- **Tags & Units Tab**: Suite-wide explorer to browse, search, and aggregate resources linked to any `#tag` (e.g. `#unit-1`, `#revision`, `#oral-exam`). Features quick tag pills, real-time search filtering, category tabs (`[ALL]`, `[DOCS]`, `[LESSONS]`, `[MINDMAPS]`, `[TESTS]`, `[PLANNER]`, `[GRADES]`, `[360° DOSSIER]`), and 1-click `[OPEN]`, `[360° DOSSIER]`, and `[LINKS & TAGS]` modals.
- **Archive & Rollover Tab**: Complete year-end and term rollover suite. Teachers can archive completed school years, clean up obsolete sessions, and reset rosters safely.
- **Data Health (Moved to General Config)**: The cross-tool integrity scanner has moved to **General Config → Data & Backups → Cross-Tool Data Health Check** (`#gcDataHealthSection`, `js/pages/general-config-health.js`). Opening `file-manager.html?tab=health` redirects there automatically. It audits `class-groups.js` (missing/duplicate class & student UUIDs), core configs (`config.js`, `launcher-config.json`, `export-config.json`, `bookmarks.json`), `user/grades/`, `planner-config.js`, Board sessions (`user/mindmaps/` and legacy `user/constellations/`, skipping `history/` & `templates/`), `user/class-plans/plans.js`, `user/administrative-groups.json`, `user/participation/` & `user/group-participation/`, `user/schedules/` & `user/oral-marking/`, and `user/links-registry.json` — with category filter chips, **Auto-Relink All**, **Prune Orphaned Links**, **Open Group Editor**, **Re-scan**, and per-issue repair controls (**Relink**, **Prune Link**, **Unlink Class**, **Open in Tool**, **Open File**, **Show in Folder**, **Remove Entry** / **Delete File**).
- **Sync Tab**: Local and background auto-sync configuration with conflict resolution dialogs, including side-by-side **Compare & Merge** (with JSON/JS pretty-printing, per-hunk resolution, manual editing, and optional `.bak` archiving) when both copies have been modified since the last sync. Automatically handles `.cstz` board archives under the `mindmaps` category.

<details>
<summary><strong>Keyboard Shortcuts</strong></summary>

| Shortcut | Action |
|---|---|
| `Enter` | Confirm inline rename |
| `Esc` | Cancel inline rename |
| `Ctrl/Cmd + C` | Copy selected files |
| `Ctrl/Cmd + X` | Cut (move) selected files |
| `Ctrl/Cmd + V` | Paste into current folder |
</details>

---

### class-management.html

Active classroom control panel for student scoring, timers, class working modes, and remote controls.

#### Features
- **Unified Control Menu & Floating Mini-Dock (`#timer-popup.ucm-popover` & `#cms-unified-dock`)**: Combines the **Timer, Stopwatch & Sequences** (with `1m`/`3m`/`5m`/`10m`/`15m` quick presets, plus a multi-step **Sequences** builder with per-step labels, minutes/seconds, per-phase working mode selector, per-phase timer end sound selector, optional per-step beep overrides, cycle/repeat counts including infinite looping, saved sequence presets persisted in both `localStorage` and `user/config.js`, live step/cycle badges & next-step preview across sticky/fullscreen/working-mode/presentation displays, and a **Skip Step** control), **Sound & Volume** (ambient noise type selector, play/stop, mute, volume slider, and Score SFX mute toggle), **Class Modes** (Quiet Work `shush.svg`, Group Work `people-group.svg`, Conversation `speech-bubbles.svg`, plus active mode Minimize/Restore/Close bar), and **Presentation Window Controls** (Present/Stop, Freeze, Pin Always-on-Top, Default Size, Maximize, Dock Left/Right, and Presentation Mirror Toggles) into a single compact Light Neobrutalist control popover and a single draggable bottom-right **Unified Floating Mini-Dock** (`#cms-unified-dock`) built exclusively with SVG icons from `assets/icons/` and responsive wrapping for narrow screens (`<= 720px` down to `320px`). Includes background ambient soundscapes (Ocean waves `ocean.svg`, Wind `wind.svg`, Flower/Spring `flower.svg`, Music `music.svg`, White/Pink/Brown noise, and custom audio files with recursive subfolder scanning in `user/custom-data/sounds/`), custom images (`user/mode-image/`), animations, and sound effects. When active, the timer banner is **sticky** at the top of the viewport during roster scrolling, while live transport controls (`Play/Pause`, `+30s`, `Skip`, `Stop`, `Detach`), minimized mode & fullscreen timer pills (`#mode-minimized-pill`, `#timer-minimized-pill`), ambient sound volume/mute, and presentation window controls (`#cms-pres-popup`) appear side-by-side inside the unified bottom-right dock without multi-pill overlap. Mode sound settings take effect immediately upon saving without needing to restart the mode, with built-in instant **Test Sound** and **Preview Chime** buttons in the Mode Editor, live slider volume feedback, a dedicated gentle ascending chime sequence that never terminates background ambient sound, and strict safeguards preventing timer end alarms from ever playing as ambient loops. When a working mode is active in fullscreen (`#mode-animation-overlay`), `#ucm-dock-mode-overlay-controls` groups timer/transport controls, mode shortcuts, a compact **Ambient Noise** popover (`#mode-overlay-noise-toggle-btn`), and a **Sound Effects** popover (`#mode-overlay-sfx-btn`, shown whenever custom sound buttons are configured) with viewport-clamped positioning for narrow screens.
- **Unified Fullscreen Focus & Time Overlay (Timer, Stopwatch, Clock & Merged Dual View)**:
  - Redesigned with strict **Light Neobrutalism** (`#f5f5f0` warm canvas, 2.5px solid `#333333` charcoal borders, 5px solid offset shadows, fluid tabular Lexend numerals) eliminating legacy fluorescent green/red screen flashes and outdated Courier New fonts.
  - **4 Flexible View Modes**: Segmented top toolbar switches seamlessly between **Timer** (countdown), **Stopwatch** (count-up), **Clock** (real-time clock & full date), and **Dual View / Merged** mode.
  - **1-Click Merged / Dual View**: Simultaneous presentation of the real-time clock & date banner alongside the active countdown timer or stopwatch, allowing students and teachers to track the scheduled time of day and remaining activity duration at a glance on the same screen.
  - **Theater Mode**: 1-click high-contrast dark projection mode (`#141416` dark stage) optimized for beamers, smartboards, and darkened classrooms without eye strain or white glare.
  - **Integrated Ergonomic Controls**: Non-intrusive bottom toolbar with hours/minutes duration inputs, beeps selector, transport controls (`Play/Pause`, `Stop`, `+30s`, `-30s`), and class working mode shortcuts (`1 Quiet`, `2 Discussion`, `3 Group`). Toggleable ambient noise panel with 100% SVG icons (zero emojis). Synchronized live with secondary presentation and beamer displays.
- **Unified General Settings Modal (`#settings-modal`)**: Streamlined Neobrutalist tabbed configuration dialog replacing scattered standalone modals with a single unified, 8-tab interface modeled after General Config:
  - **9 Sidebar Tabs**: Fast, one-click access to **General** (coefficients, layout mode, animations, quick links), **Teams** (team names, colors, border styling), **Badges** (badge sets, point values, icons), **Sounds** (timer end sounds, background ambiances, SFX volumes, audio import), **Modes** (working modes, mode sets, images, sounds, instructions), **Roles** (role titles, expectations, explanations), **Auto-Flag** (dynamic rules, metrics, operators, random pick weights), **Shortcuts** (interactive hotkey customizer and conflict checker), and **Animations** (badge flash size, team reveal duration, and animation styles saved to `user/cm-animation-settings.json`).
  - **Preserved Header Ergonomics**: The top bar settings button opens the unified dialog directly without altering the top menu bar layout or navigation.
- **Empty Team Creation & Manual Drag-and-Drop (Option D)**: In the Team Creation modal, teachers can click **Option D** to instantly generate 1–12 empty teams. Each empty team displays a dedicated Light Neobrutalist dropzone (`.empty-team-dropzone`). Teachers can drag and drop students directly into empty or existing teams, or right-click any student to use the collapsible **Assign to Team** context menu palette for rapid manual team allocation.
- **Manual Student Highlighting & Spotlight Animation**: Spotlight any individual student at will with the exact 4-second pulsating gold blinking effect used by the random picker. Highlights the student card with `.picked-blink`, animates the top bar display name, logs the highlight event to session history, and broadcasts real-time spotlight animations to secondary presentation and beamer displays. Triggerable via:
  - The **Eye icon button** (`.btn-highlight`) on each student card in the roster controls.
  - The **Highlight Student** item in the right-click roster context menu.
  - **Alt+Click** or **Shift+Click** on the student's name in both standard roster view and interactive seating plan view.
- **Roster & Scoring**: Award participation marks (**+** / **−**), badges, and strikes. High-density Light Neobrutalist layout with compact 24px vertical roster items, 20px tactile scoring buttons (`.btn-mini`), pill-encapsulated point badges, distinct visual contrast between picked students (warm amber highlight) and absent students (muted dashed styling), and structured team card headers. On narrow displays (down to 340px width), student items remain single-line and compact, allowing over twice as many students to fit on screen vertically. Context menu for attendance, flagging, and role assignment. Respects custom student display names.
- **Roster Settings & Popups**: Comprehensive 3-tab configuration popup (*Display*, *Grouping*, *Tools*), Class Selection modal, and Timer modal. On mobile and narrow screen widths, modals are anchored with fixed viewport positioning and centered alignment to prevent edge clipping or right-side clamping. Allows scaling student name font sizes on the board (`A−` / `A` / `A+`) and presentation display independently with live rem readouts. Interface toggles (sounds, SEN, roles, badges, autoflag, anim, seating plan view), sort order, and mirror settings automatically persist in `user/config.js` under `CLASS_MANAGEMENT_CONFIG.rosterSettings` and `uiSettings`, restoring seamlessly across application reboots.
- **Auto-Flagging & Criteria Engine**: Multi-color student auto-flagging with customizable criteria (Bottom/Top % Net Score, Net Points, Attendance Rate, **Participation Grade** computed from Participation Tracker rules, badges, and expression formulas) with weighted random picking multipliers.
- **Team Maker & Picker**: Random student picker with drumroll sound, team auto-balancer, and role generator.
- **Presentation View**: Projects roster state, active badges, and points onto a second screen with independent freeze controls.
- **Multi-App Phone Remote (beta, `phoneRemote` dev feature)**:
  - Shared **RemoteHost** SDK (`js/shared/remote-host.js`) and modular mobile client (`pages/remote.html`, `js/remote/remote-core.js`, `js/remote/views/*.js`) supporting **Class Management** (scoring, badges, timer, random student picker, absence/flagging, soundboard, presentation toggle), **Board** (page navigation, zoom/fit, node/group focus, mirror/curtain toggles, quick text note & photo capture), and **Games / Learning Tools** (flashcards, team scores, timer, and live **Multiplayer Quiz** host controls).
  - Beginner-friendly **Easy Connect Wizard** with automatic Wi-Fi readiness check, large auto-auth QR code, live connection test ping, plain-language troubleshooting drawer, desktop `tutorial.js` spotlight tour, and a skippable 3-card first-run tour on the phone.
  - *Local Mode*: Node server (`js/server/classroom-server.js`) on port `8787` for local Wi-Fi control.
  - *External Mode*: Connects via WebSocket relay for internet access.
- **Session & Student ID Integrity Safeguards**: Guarantees strictly unique session timestamps (`session.id`) across quick saves, autosaves, and multi-class batches, preventing accidental state clobbering.
- **Comprehensive Interaction & Pedagogical Timeline Logging**: In addition to pluses and minuses, every significant classroom event is logged into `sessionHistory` with ISO timestamps, elapsed offsets, and rich metadata (`meta: { durationSec, remainingSec, studentId, teamId, isAbsent, inExam }`). Events captured include timer starts/stops/expirations, random student and team picks, attendance toggles (absent/present), working mode transitions (Quiet Work, Group Work, Conversation), and exam session activations. Powers the interactive multi-track timeline visualization in Participation Tracker.
- **Exam Session Mode & Automated Planner Test Detection**: Right-clicking any student on the roster offers **Exam Session** to mark all students as sitting an examination with a purple status banner and student exam badges. Selecting a class with a test scheduled for today in Weekly Lesson Planner automatically prompts the teacher to activate Exam Session mode. Marking a session as an exam immediately creates and persists the session file to disk (`user/groupParticipation/<class>/YYYY-MM-DD_<class>.js`) even without any student points or interactions, and tags the session with `isExam: true` so it is isolated from regular classroom participation scoring. When activated, the Exam Session banner automatically detects linked [Grade Sheet](#grade-sheethtml) tests, displays an interactive quick link chip with 1-click deep navigation directly into Grade Sheet, and synchronizes student absences bidirectionally in real-time over `BroadcastChannel ('cmt-grades')` and direct disk storage.

---

### board.html

Interactive mind-map, visual board, constellation session maps, and whiteboard canvas.

#### Features
- **Import Text from Document Editor**:
  - In Board's **Import Book / Import Text** modal (`#ta-import-modal`), click **Document Editor…** to browse and filter saved Document Editor files (`.md`, `.markdown`, `.txt`, `.html`, `.htm`) across folders via `js/board/board-doceditor-import.js`, with automatic fallback from `docEditorDocs` to `user/doceditor` and desktop-only notice in browser mode.
  - Selecting a document loads its text straight into the import preview so you can search, select an excerpt, or import the entire document into the Constellation (or Book Search).
- **On-Demand AI Word Pickers (Synonyms, Antonyms, Definitions, Translations, IPA, Etymology & Word Networks)**:
  - All word-node context-menu pickers (**Word Network**, **Synonyms / Antonyms**, **Definitions**, and **Translation / IPA / Etymology**) are available for any word node—even words not yet in the vocabulary database.
  - Each modal includes an on-demand **Generate with AI** bar (`js/board/board-ai-pickers.js` via `SlmService`) that uses surrounding board context (group title, attached notes, connected neighbors) to append AI-badged suggestions alongside existing database entries.
  - **Word Network** supports both full-network generation and per-category AI generation (Synonyms, Antonyms, Other Forms, Hypernyms, Hyponyms, IPA, FR/DE/IT, Etymology); **Translation** includes a target-language selector (`FR`, `DE`, `IT`, or `FR + DE + IT`); and an optional **Save to Vocab DB** toggle persists confirmed AI suggestions back to the local vocabulary bank.
- **Lined & Squared Board Backgrounds, Styles, Page Reuse & Intersection Snapping**:
  - **Per-Page Ruling**: Toggle between **None**, **Lined**, and **Squared** from the Board right-click context menu or **Toolbar → Board → Lines** (`#con-tb-lines-btn`), choosing any line **colour** and **spacing** (`12–160 px` with quick presets).
  - **Saved Ruling Styles**: Save custom `(type, colour, spacing)` combinations as named ruling styles in `board-config.json` (`BOARD_CONFIG.boardLineStyles`) for one-click reuse, or apply/delete styles anytime.
  - **`.cstz` Page Reuse**: Copy ruling (and background colour) from any other page in the current `.cstz` session, or apply the current page's ruling to all pages.
  - **Line & Intersection Snapping**: When lines are active and **Snap** is enabled (`#con-snap-toggle-btn`, bypassable with `Alt`), element dragging/resizing snaps to lines, and drawing tools (shapes, lines, arrows, polygons) snap endpoints and vertices to **grid intersections** (or horizontal lines when lined).
  - **Full Sync & Export Parity**: Board lines persist per page in `.cstz`/`.js` saves, page cache, undo/redo, live presenter/mirror displays, and PNG/PDF canvas exports.
- **Multi-Window Board Sessions & Smart Routing**: Open and run multiple independent Board windows side-by-side or on multiple monitors, provided each window displays a distinct session or file:
  - **File Menu Duplicate to New Window**: Duplicating a file from the Board File menu (or keyboard shortcut) writes the copy to disk and opens the newly duplicated file in a separate Board window while keeping the original file untouched in the current window. If linked to a Planner timeslot, teachers can optionally choose to launch the timeslot picker in the newly opened window to relink the duplicate.
  - **Conflict-Free File Protection**: Attempting to open a file that is already loaded in an active Board window smoothly brings that window to the front and focuses it, preventing conflicting concurrent edits or duplicate autosaves.
  - **Clean Blank Window Reuse**: Opening a file from the Launcher, File Manager, or other suite tools automatically reuses an existing clean/untitled Board window (if available and not modified), keeping workspace windows tidy.
  - **Smart Launcher App Card Launching**: Clicking the Board card in the Launcher focuses a blank Board window if one is open; if all active Board windows have files loaded, it automatically spawns a new blank Board window.
  - **In-Board "New Window" Button & Shortcut**: A dedicated **New Window** action button in the toolbar's File group (and shortcut registry) allows teachers to instantly open an empty Board window on demand.
  - **Context Menu Integration in Launcher & File Manager**: Right-clicking files (`.cstz`, `.js`, `.json`, `.md`, `.html`, `.pdf`, media) or folders anywhere they appear in Launcher (Recent Files modal, sidebar recent documents, sidebar pinned items, Unit & Tag Explorer) or File Manager (Recent tab, Browse tab, Folders, and Tagged resources) offers **Open location** (reveals and highlights the item in the desktop file manager) and **Open file in system** / **Open folder in system** (launches directly in the operating system's default application).
- **Unified Collapsible Toolbar Drawer (Pinned vs. Auto-Hide on Hover)**: Eliminates visual discrepancy between the main teacher view and the clean mirrored display. The entire sticky top section—encompassing the main menu toolbar, the snippet navigation bar with live page thumbnails, and the drawing menu—is housed in a unified Light Neobrutalist drawer (`#con-toolbar-drawer`).
  - **Pinned Mode (Default)**: Keeps the entire toolbar permanently visible in the document flow. The toolbar includes a dedicated **Pinned** button with an official SVG pin icon (`assets/icons/pin.svg`) to toggle modes.
  - **Auto-Hide Mode**: Smoothly glides the unified drawer upward via GPU-composited `transform: translateY(...)`, freeing up full vertical canvas space so the teacher sees the board starting from coordinate $(0,0)$ matching the presentation mirror display.
  - **Hover & Peek Handle**: A slim Neobrutalist peek tab at the top edge (`▾ Menu`) and an invisible top-edge hover sensor seamlessly bring down the toolbar when the mouse approaches, complete with an inline pin button to re-lock the drawer open.
  - **Zero Disruption to Mirrored View**: The hover collapse/uncollapse uses composite-only GPU transforms that preserve document flow and layout coordinates. Viewport coordinates remain rock-solid, ensuring the projector/mirror display never jitters, jumps, or hashes abruptly during mouseover.
- **Unified Neobrutalist Context Menus & Action Grids**: All right-click context menus across the board canvas—including **Nodes**, **Notes**, **Links & Connectors**, **Groups**, **Masks**, and **Media** (Images, PDFs, Sound recordings)—follow a harmonized design mirroring the two-column "Add to Board" menu.
  - **Standardized Header**: Each popup includes a branded Light Neobrutalist header with an official SVG icon, entity label, and an instant top-right close button (`✕`).
  - **Categorized Sections**: Controls are logically grouped under titled section dividers with descriptive micro-icons (*Vocabulary & Relations*, *Appearance & Style*, *Typography & Text*, *Stroke Type & Routing*, *Label & Flow*, *Group Members*, *Adjustments & Filters*, and *Actions & Tools*).
  - **Two-Column Action Grids**: Tools and operations (Duplicate, Link, Blink, Lock, Crop, Trim, Fullscreen, Copy, Cut, Paste, Auto-fit, and Dissolve) are organized into balanced two-column action grids (`.con-board-ctx-action-grid`) with tactile hover states and red `.danger` styling for destructive operations.
- **Default Welcome Showcase Board**: When opening Board for the first time without an active session file, the application automatically populates an exhaustive interactive demonstration board showcasing all primary capabilities:
  - **Interactive Nodes & Widgets**: Concept words, KaTeX math formulas, interactive countdown timers, randomized dice/number rollers, and masked mystery elements for retrieval practice.
  - **Rich Sticky Notes & Checklists**: Styled card checklists, teacher presentation callouts, formatted keyboard shortcut reference guides, and context-aware selection formatting (right-clicking highlighted note text reflects the actual font size on the styling slider and measurement display for granular in-place adjustments).
  - **Audio Lab & Waveforms**: Embedded procedural 16-bit PCM WAV chimes, sound trigger nodes with one-click listening, waveform timeline scrubber, and speed controls.
  - **Video & Media Walkthrough**: Embedded 320x180 WebM video widget with play/pause, timeline seeking, and fullscreen projection.
  - **Visual Links & Connectors**: Multiple relationship routing styles including smooth curved beziers, straight arrows, orthogonal stepped links, animated flowing dashes, text relationship labels, multi-point curve tracing with interactive waypoints, and automatic obstacle avoidance.
- **Multi-Point Curve Tracing & Automatic Obstacle Avoidance**:
  - **Arbitrary Curve Tracing (Waypoints)**: Add multiple custom bend points along any link to trace complete custom paths across the board canvas. When a link is selected, interactive waypoint handles and subtle ghost split handles at each segment midpoint allow teachers to drag and create bend points with real-time feedback. Waypoints interpolate smoothly using a Catmull-Rom cubic Bézier spline ($C^1$ continuity), preventing abrupt angle breaks. Right-click, Alt+click, or double-click any waypoint handle to delete it.
  - **Automatic Obstacle Avoidance**: Toggle **Avoid Obstacles** in the Link & Arrow Style context menu (`#con-edge-ctx-menu`) to automatically calculate collision-free detour routes around intermediate word nodes, sticky notes, media widgets, and tables with safe clearance margins. The path dynamically recalculates in real-time as objects are moved around the board canvas.
  - **Export & Presentation Mirror Parity**: Multi-point curves and avoided routes render identically across vector SVG exports, Canvas drawings, high-resolution PDFs, and live secondary presentation displays.
  - **Structured Data Tables**: 4x4 matrix grids with headers, cell formatting, status badges, and embedded node cells.
  - **Canvas Shapes & Thematic Groups**: Color-coded containers grouping each domain with directional indicator arrows.
  - **On-Demand Reload & Premade Library**: Teachers can re-load or reference the Showcase Board anytime via the toolbar **Showcase** button (`[Showcase]`), or insert it and any stock/custom premade library item directly from the top toolbar **Library** button or at the exact right-click coordinate via the **Insert Premade Library Item** icon shortcut in the board context menu's *Tools & Canvas* row (`.con-board-ctx-modes-row`).
- **Zero-Teardown Smooth Undo / Redo (`Ctrl/Cmd + Z` / `Y`)**: Comprehensive non-destructive in-place reconciliation engine for undo and redo operations. Restoring past canvas snapshots mutates live DOM nodes, sticky notes, SVG line edges, freehand drawing paths, vector shapes, interactive tables, masks, and media in-place without container teardowns, SVG flashing, or scroll jumping. Features dedicated in-note formatting history (restoring formatting cleared via <kbd>Ctrl+Space</kbd> or the Clear Formatting action upon pressing <kbd>Ctrl+Z</kbd> while preserving subsequent text typing undo), maintains contenteditable native undo when typing in note cards and table cells, and instantly synchronizes changes across presentation mirror displays.
- **Instant In-Memory Multi-Page DOM Caching**: Multi-page constellation sessions cache pre-rendered detached DOM subtrees and live JavaScript state directly in memory (`_conPageDomCache`). Switching between pages with dozens or hundreds of nodes, KaTeX math formulas, movable mask rectangles, and SVG drawings executes instantaneously (< 3ms) in 60fps without synchronous DOM teardown, KaTeX re-compilation, or layout reflow cascades. Features an LRU memory bounds safeguard (max 8 pages), full mask lifecycle persistence, and seamless background synchronization with disk auto-save and secondary display mirror broadcasts.
- **Offline Voice Recognition & Dictation**: Offline speech-to-text dictation supporting English, French, German, and Italian with high accuracy, live audio waveform visualizer, continuous speech transcription, automatic punctuation, search integration, and **Copy to clipboard**. Features an integrated voice search mic trigger in the search overlay, a dedicated **Dictate mini button** on sticky note mini-action bars for cursor-aware in-place voice typing, and live subtitle caption broadcasting to secondary presentation/projector displays.
- **Offline Audio File Transcription Studio & On-Import Transcripts**: 100% offline speech recognition for imported or placed audio recordings (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.aac`, `.flac`, `.webm`) using local quantized Whisper neural models via background Web Workers.
  - **On-Import Quick Notification**: Dragging and dropping an audio file or selecting via the file picker triggers a non-intrusive Light Neobrutalist notification pill with a 1-click **Create Transcript** action.
  - **Multi-Point Canvas & Menu Access**: Open the Transcription Studio anytime from the audio player control bar (`[Transcript]` button), the right-click audio style menu (**Transcript**), or the Manage Media dialog.
  - **Chunked Window Transcription with Live Progress**: Automatically slices audio into 30-second Whisper inference windows with RMS silence skipping and continuous progress reporting (`%`, chunk counts, and live recognized preview text).
  - **Integrated Action Studio**: Review and edit recognized text, copy to clipboard, spawn as a sticky note (`+ Note`), convert sentences to connected concept nodes (`+ Nodes`), export as Markdown/Text documents via the universal Export Studio, or attach directly to the audio player for persistent session storage.
- **Attached Node Note Hover Button & Display Toggle**: When a note is linked to a word node (via *Add Note* in the context menu, Wiktionary definition picker, or file loading), a small circular note button appears in the top-right corner of the node adjacent to the emoji dot. The button reveals smoothly on node hover (`opacity: 0.85`, scaling with a yellow accent on direct hover). Clicking the button instantly toggles the attached note's display—completely hiding the note from the canvas (`display: none`) to eliminate visual clutter, or restoring it completely (`display: ''`) with full formatting, text, and KaTeX math formulas intact.
- **Interactive Sound Nodes**: Sound files inserted from attachments, recordings, or media tools are placed directly as interactive Sound Nodes on the board canvas. Clicking a sound node opens an anchored Neobrutalist action popover featuring **Play**, **Pause**, **Stop**, **Open App** (opens the audio track in the operating system's default media player), **Folder** (reveals the file or `.cstz` archive in the system file explorer), time duration display, and an interactive seeking slider. If the board is loaded from a `.cstz` archive, opening in the system player automatically highlights the archive location and extracts the audio file for playback. Audio updates and scrubbing stream in-place via throttled micro-messages without triggering DOM rebuilds on secondary presentation/mirror displays.
- **Board Sound Effects & Audio Feedback (Custom Sounds & Subfolder Search)**: Configurable auditory cues when actions are realised on the canvas (revealing vocabulary words, masking notes, connecting links, creating nodes, grouping elements, rolling classroom tools, saving sessions, and exports). Includes:
  - **Zero-Dependency Built-in Synthesizers**: Instant, zero-latency procedural Web Audio sound presets (*Chime, Bubble Pop, Soft Click, Latch Snap, Soft Whoosh, Ascending Fanfare, Camera Shutter, Resonant Ding, Drop Thud, Shimmer Sparkle*) with no external audio file requirements.
  - **Custom Audio Files with Deep Subfolder Discovery**: Select custom sound files (`.mp3`, `.wav`, `.ogg`, `.m4a`, `.flac`, `.aac`, `.webm`, `.opus`) stored in `user/custom-data/sounds/` or anywhere on disk. Deep recursive scanning discovers files across nested subfolders and organizes them in `<optgroup>` directory categories.
  - **Live Search & Category Filtering**: Filter actions and sound filenames in real time in the Customise Board modal.
  - **Debounce Burst Protection & Presentation Echo Isolation**: Rapid multi-item interactions (e.g. unmasking 30 words in a group) trigger a clean single sound burst without blaring audio overlap. Sounds trigger exclusively on the host display to prevent double audio echo when secondary presentation displays are open.
- **Interactive Video Nodes**: Video attachments inserted onto the board canvas can be placed as compact, draggable **Video Nodes** (or converted to canvas video boxes via the media manager or popover action). Clicking a video node opens an anchored Neobrutalist action popover with **Play/Pause**, **Stop**, **Mute / Unmute**, **Fullscreen**, **Convert to Canvas Box**, **Open App** (launches the video in the default desktop video player), **Folder** (reveals the file or `.cstz` archive in the file explorer), seek slider, and live time readouts. Video playback and scrubber state stream smoothly in-place via throttled micro-messages to mirrored presentation displays.
- **Book, Novel & Document Reader / Importer (EPUB, MOBI, DOCX, ODT, PDF, HTML, TXT)**:
  - **Subfolder Hierarchy & Breadcrumb Folder Navigation**: Automatically scans `user/custom-data/books/` recursively. Features an interactive folder dropdown, `⬆ Up` parent directory navigation, and breadcrumb trails (`Books > Grade 10 > Classics`) for navigating large book collections.
  - **Format Support (EPUB, MOBI, DOCX, ODT & PDF)**: Reads EPUB archives, native MOBI (Mobipocket / KF8) ebook files, Microsoft Word (`.docx`), OpenDocument (`.odt`), and Adobe PDF (`.pdf`) documents with zero external dependencies or command-line tools, extracting text and structural content cleanly.
  - **Universal Page Number Engine & 1:1 PDF Citations**: Adobe PDF files extract with exact 1:1 page breaks (`[p. 1]`, `[p. 2]`, ...). EPUB, DOCX, and ODT documents automatically detect explicit publisher page breaks, soft breaks, and section headers, with a standardized synthetic pagination fallback (~1750 characters/page with `~` indicator) when publisher page markers are absent.
  - **Instant Non-Intrusive Search Across All Files (`📚 All Books`) & Single Books**: Search queries across every book in your library or within the loaded book without UI freezing or sluggishness. Keystrokes update match counts and preview cards instantly without prematurely activating or selecting text in the book viewer, without stealing keyboard focus, and without disruptive scroll jumping. Pressing <kbd>Enter</kbd> or clicking ▲/▼ steps through occurrences, selects the match, and highlights it with an animated gentle blinking red underline centered in the viewport.
  - **Interactive Page Navigation & Jump**: Jump to any page with the `Page [ # ] [ Go ]` control or view live position updates (`p. 14 / 248`) during scrolling and text selection.
  - **On-Demand Search Preview Drawer (`☰ Results (N)`)**: Search matches inside books feature an expandable preview tray displaying contextual snippet cards with highlighted keywords, book title tags, and exact page numbers. Clicking any preview card immediately loads that book (if needed), highlights the match, and scrolls to that occurrence in the book.
  - **1-Click Constellation Note & Vocabulary Search Ingestion**: Import selected excerpts or complete texts directly into Constellation sticky notes or Board Vocabulary Search with page citations intact.
- **IPA Phonetic Keyboard (`Alt+I`)**: Floating, draggable International Phonetic Alphabet keyboard with categorized tabs (Short vowels, Long vowels, Diphthongs, Nasal vowels, Plosives, Fricatives, Affricates, Nasals, Approximants, Stress & Tone markers, Diacritics, and Curated Language Sets for English RP/GenAm, French, German, and Italian). Supports one-click insertion:
  - **In Note**: Inserts the IPA buffer at the active caret position inside sticky notes or selected notes.
  - **In Node**: Inserts into active inline node text inputs or appends phonetics to selected word nodes.
  - **+ Node**: Spawns a brand-new word node containing the IPA transcription at the viewport center or next to selection.
  - **+ Note**: Spawns a brand-new sticky note containing the IPA transcription.
  - **Direct Insert Mode**: When enabled, clicking any phonetic key directly writes to the active cursor/target without stealing focus. Includes slash `/.../` and bracket `[...]` wrappers, clipboard copy, buffer clear, and persistent drag position memory.
- **Mind-Map Canvas**: Draggable nodes, synonym/antonym connections, Wiktionary definition fetching, shape formatting, and color preset swatches. Includes quick creation shorthands: `,,` for separate words, `_` for phrases, `//` for two lines, `++` for automatic group clustering (leaving single `+` available for literal text), and `--` / `>` / `<` / `<>` for links and directional arrows. When adding multiple nodes as a horizontal row, rendered node widths are dynamically measured to prevent overlap.
- **Zipped Archive Storage (`.cstz`)**: Saves all canvas data, multi-page layouts, version histories, and embedded media assets into a single portable `.cstz` archive in `user/mindmaps/` (organized into class-named subdirectories `user/mindmaps/<ClassName>/` when a class group is selected, or at the root when none is active). Media assets are stored uncompressed for fast, spike-free saves.
- **Open File & Open Location Folder**: Dedicated toolbar buttons in the File menu to instantly launch the current board session file in the OS default application or reveal and highlight its location folder in the system file manager (Explorer/Finder).
- **Universal Bookmarks & Deep Link Nodes (`.con-node-link`)**:
  - **Click Model**: Single Left-Click selects and moves normally; Double-Click (or clicking the launch arrow badge) activates the link immediately; Right-Click opens the comprehensive Neobrutalist Action Popover (`#con-link-style-overlay`).
  - **Universal Link Targets**:
    1. *Web URLs / Bookmarks*: Launch directly in the integrated Web Browser mode of Viewer (`pages/viewer.html?url=...`) with Back/Forward/Reload navigation, address input bar, URL copy, bookmark star, and "Open in System Browser" controls, or open directly in the operating system's default browser.
    2. *Current Board Canvas Elements*: Smoothly pan and center the viewport on any node or sticky note (`#node:<id>`, `#note:<id>`), triggering a pulsating highlight halo (`.con-link-highlight-pulse`). Full multi-page support: link to nodes and notes located on **other pages** of the same constellation session (`page:<pageIndex>:node:<id>`, `page:<pageIndex>:note:<id>`) with an interactive page filter bar (`[All Pages]`, `[Page 1]`, `[Page 2]`, ...), search filtering, and automatic page switching upon activation.
    3. *Other Mindmaps*: Open any `.json`, `.cstz`, or `.js` constellation map from `user/constellations/` or `user/mindmaps/` in a fresh Board window or load it directly into the current window with unsaved changes protection. Features full hierarchical folder navigation with breadcrumbs, subfolder browsing, parent folder navigation (`[⬆ Up]`), and real-time filtering.
    4. *Document Editor Documents*: Open any Markdown file (`.md`) from `user/doceditor/` or `user/document-editor/docs/` directly in Document Editor, with hierarchical folder navigation and breadcrumbs.
    5. *Suite Apps & Grade Sheets*: Launch class grade sheets, test evaluations, planner lesson slots, and participation tracker records via canonical `LinksService` URNs.
  - **Canvas Drag-and-Drop & Instant Paste**: Dropping or pasting (<kbd>Ctrl+V</kbd>) any web URL string onto the board canvas immediately spawns an interactive Link Node with auto-detected hostname, title, and tags.
  - **Netscape HTML Bookmark File Importer**: Bulk import browser bookmarks exported from Chrome, Firefox, Safari, and Edge directly into `user/bookmarks.json` and Board.
  - **Multi-Layout Insertion**: Place imported bookmarks as individual nodes, a Vertical Stack column, a Grouped Stack enclosed in a Neobrutalist container card, or a balanced Grid Matrix.
- **Autosave & Dirty-State Tracking**: Background autosave with configurable intervals (from 15s, 30s, 45s, 1m, 1.5m, 2m, 5m, up to 10 minutes or custom minutes) and dirty tracking (uses fast cached snapshots for zero lag). Manual saves (`Ctrl+S` / Save button) explicitly rebuild fresh high-fidelity visual snapshots for all pages and persist them into the archive. When closing the window with unsaved changes, a protective timed modal offers **Save & Close**, **Discard**, or **Cancel** (and `Escape`) to prevent accidental data loss.
- **Presentation Mirror Controls**: Compact Neobrutalist icon toolbar on secondary presentation displays (and mirror host) with hover tooltips for freeze/unfreeze, always-on-top window pinning (`pin.svg`), resize, maximize, left/right docking, and session closing. Live timer synchronization is integrated directly into clock widget constellation nodes synced from [Class Management](#class-managementhtml).
- **Custom Keyboard Shortcuts & Quick Actions (Including Pinned Library Items)**: Fully audited and configurable keyboard shortcut mapping within Board with conflict prevention (customized or cleared shortcuts cleanly suppress hardcoded legacy key listeners). Includes fine-grained 1px and 10px fast movement/nudging for nodes, sticky notes, shapes, tables, freehand drawings, media items, and focused groups via customizable keystrokes (default <kbd>↑↓←→</kbd> and <kbd>Shift+↑↓←→</kbd>), with full undo/redo, edge re-routing, group refitting, and mirror presentation synchronization. Also features **Mouse Light Pointer** (presentation laser dot following the mouse on the teacher's board and secondary display with instant feedback), speech-to-text **Voice Dictation** (<kbd>Ctrl+Alt+V</kbd>), **Record Board Video**, Text/Move mode (<kbd>Ctrl+W</kbd>), Drawing Pen (<kbd>Ctrl+D</kbd>), and Hand/Pan Tool (<kbd>H</kbd>). Pinned shortcuts seamlessly integrate across the interface: a dedicated **Quick** toolbar dropdown menu with action titles, icons, and shortcut badges, an inline 1-click icon bar, and a dynamic **Pinned Shortcuts** section in the right-click board context menu. **Pinning Premade Library Items**: Any stock widget, template, callout, or user-saved library snippet can be pinned directly to the menu bar via a 1-click **📌 Pin** button on cards in the Premade Library modal (or managed under the *Premade Library* tab in Customise). Pinned library items appear as 1-click ✨ sparkle buttons in the toolbar bar, in the Quick dropdown, and in the canvas right-click context menu (which inserts the item centered exactly at the right-click coordinate), with support for optional custom hotkey assignment.
- **Universal Clipboard & Multi-Layer Copy / Cut / Paste (`Ctrl+C`, `Ctrl+X`, `Ctrl+V`, `Ctrl+D`)**: Complete clipboard lifecycle for all 7 visual board layers: word nodes, sticky notes, freehand drawings, geometric shapes, structured tables, groups, and pictures/media items. Selected pictures and images can be copied (<kbd>Ctrl+C</kbd>) or cut (<kbd>Ctrl+X</kbd>) and pasted (<kbd>Ctrl+V</kbd>) or duplicated (<kbd>Ctrl+D</kbd>) with exact dimension scaling, aspect ratio, custom opacity, visual filters (brightness/contrast/saturation), and presentation mirror display sync. Groups containing pictures, notes, drawings, or shapes preserve all member relationships, bounding box refitting, and synchronized drag/resize behavior upon paste.
- **Chromium Native Zoom & Mirror Sync**: Full support for native zoom shortcuts (`Ctrl +` / `Ctrl =`, `Ctrl -`, `Ctrl 0` to reset to 100%) and `Ctrl + MouseWheel` smooth zooming. Zooming on the main Board view automatically synchronizes in real-time to the secondary presentation/mirror display.
- **Grouping Elements & Invisible Groups**: Group any combination of word nodes, sticky notes, drawings, shapes, and images together into unified movable units. Multiple items including images can be selected via marquee drag or <kbd>Shift/Ctrl</kbd>-clicking, and grouped via <kbd>Ctrl+G</kbd>, the multi-selection context bar, or right-click menu. Choose standard colored container cards or create an **Invisible Group** (no border and transparent background, or directly via <kbd>Ctrl+Shift+G</kbd>). Toggle any existing group between visible and invisible via the **Invisible** button or the transparent swatch (`⊘`) in the group context menu, preserving effortless coordinated drag-and-drop movement, proportional resizing, and real-time secondary mirror display synchronization without visual frame clutter.
- **Sequential Entity Numbering & Interactive Numbering Mode (`Alt+N`)**: Sequence and number any elements across the board canvas—including word nodes, sticky notes, container groups, and media items (images, PDFs, audio/video).
  - **Dual-Execution Workflow & Always-On Numbering Popover**: Clicking the **Number** toolbar button (`number-badge.svg`) or pressing <kbd>Alt+N</kbd> always opens a Light Neobrutalist numbering popover anchored near the trigger, allowing you to choose the sequence **Type** (`1, 2, 3`, `I, II, III`, `i, ii, iii`, `A, B, C`, `a, b, c`), **Style** (Default badge or any configured **Node Preset**), and (when elements are selected) **Direction** (9 options with descriptive tooltips: row-by-row from any corner, column-by-column left-to-right or right-to-left, strict horizontal/vertical, or exact selection order), as well as a custom starting number. When elements are selected, it numbers them in the chosen direction; when nothing is selected, it activates **Interactive Numbering Mode** with a visual cursor and floating status pill. Pressing <kbd>Esc</kbd> or clicking the toolbar button exits numbering mode.
  - **Existing-Numbers Choices**: When numbering objects while numbers are already present on the board, the popover also offers:
    - **Continue numbering**: Extends the existing numbering list, starting from the next number after the highest badge (`max + 1`).
    - **Keep old and start new**: Retains previously assigned numbers intact and starts a new numbering list from `1`.
    - **Clear old and start new**: Wipes all previously assigned numbers across the board and starts a new numbering list from `1`.
  - **Right-Click List Editing**: Right-clicking any existing number badge opens an inline edit popover to live-update the **Type**, **Style** (Default or Node Presets), and **Direction** (re-ordering the list) for that entire numbering list, remove the single badge, or clear the list.
  - **Multi-Sequence Format Support**: Choose sequence numbering formats via the Customise Board dialog (`data-pane="nodes"`): **Arabic Numbers** (`1, 2, 3...`), **Uppercase Roman** (`I, II, III...`), **Lowercase Roman** (`i, ii, iii...`), **Uppercase Letters** (`A, B, C...`), or **Lowercase Letters** (`a, b, c...`).
- **Spatial Entity Sorting (`Alt+S`)**: Sort any explicit selection of 2 or more elements (word nodes, sticky notes, and media items) spatially via the **Sort** toolbar button, selection context menu, board context menu, or <kbd>Alt+S</kbd> (`js/board/board-sort.js`):
  - **Sort Criteria**: **A -> Z** / **Z -> A** (natural locale-aware alphabetical), **Shortest** / **Longest** (by Unicode letter count only), **1 -> 9** (by entity badge number), **Color** (by color/preset), **Shuffle** (random), and **Reverse**.
  - **Spatial Directions**: Reuses the 8 directional flow options (row-by-row from any corner, column-by-column left-to-right or right-to-left, strictly horizontal, or strictly vertical).
  - **Layout Modes**: **Keep Positions** (swaps sorted items into the existing spatial slots), **Tidy Grid** (arranges items in a non-overlapping grid with Compact / Normal / Wide spacing), and **Row / Column** (lines items up in a single row or column), with full Undo/Redo, group refitting, edge redrawing, and Mirror display synchronization.
  - **Customisation & Number Badge Size**: Pinned to the top-left corner of each element as a refined Light Neobrutalist badge. In the **Customise Board** modal, teachers can customize the **Badge / number size** (14px–64px with proportional typography and corner scaling), background color, text color, border color (all three supporting both `#hex` and `rgba(...)` color values with opacity and live bidirectional color-picker sync), and border width with live preview and persistence to `board-config.js`.
  - **Context Menu & Clear Actions**: Right-click context menus provide direct **Number Selected Elements** and **Clear Numbers** (on selection), as well as canvas-wide **Clear All Numbers**.
  - **Full Mirror & Vector Export Parity**: Number badges stream live in-place micro-messages to secondary presentation displays (`_conMirrorSend`, including real-time `entity-number-style` size/color synchronization) and render cleanly in high-resolution vector SVG, Canvas, and PDF exports.
- **Competence Tags & Sticky Note Cards**: Tag curriculum standards and CEFR descriptors directly to the board or individual nodes via the header **Competences** badge (`award.svg`). Clicking the header badge reveals the Board Competences popup list with interactive multi-select checkboxes, "Select All" toggle, and batch "Add to Board" actions. Clicking any competence in the list opens a Neobrutalist popover offering granular element selection (**Code**, **Title**, **Description**, **Detailed Description** with per-line toggle selection, **Domain / Category**, **Level / Year**, **Sample Tasks**, **Tags**), scope selection (this competence, selected competences, or all board competences), note card layout (**Separate notes** in a clean grid or **Single combined summary note**), card color swatches (White, Pastel Yellow, Blue, Green, Purple), and live real-time note preview. Generates formatted Neobrutalist sticky note cards on the board canvas with full undo (<kbd>Ctrl+Z</kbd>) and one-click clipboard text copying.
- **Node Styling & Visuals**:
  - **Switchable Measurement Units (px, pt, mm) in Toolbars, Customisations & Presets**: Switch units seamlessly for font sizes (`pt`, `px`) and stroke / border thickness (`mm`, `pt`, `px`) across all tools, toolbars, and context menus. In the **Customise Board** modal, default typography for nodes and notes (linked and free-floating) supports `px` and `pt`, while default border width, pen thickness, and link stroke thickness support `px`, `pt`, and `mm`. Preset editors for Node Presets, Note Presets, and Drawing Pen Presets feature inline unit selectors with real-time value conversion, dynamic min/max adjustments, live preview scaling, and persistent storage in `user/board-config.js` with internal canonical `px` backward compatibility.
  - **Node Rotation**: Rotate word nodes by quick preset angles (**0°**, **90°**, **180°**, **270°**) or enter any custom angle (**0–360°**) directly from the node context menu. Supports batch rotation across all multi-selected nodes simultaneously (via context menu or the quick `↻ 90°` action button), with rotated bounding box integration in group containers, dynamic edge boundary clipping, and live mirror synchronization to secondary presentation displays.
  - **Node Max Width / Word Wrap**: Set a maximum pixel width on any word node (rectangle or oval) via the **Width** slider in the node context menu (0–400 px, in 10 px steps; `—` = unconstrained). When a width is set, the node text wraps across multiple lines and the node grows vertically to fit. Persisted in the session file via the node `fmt` object; automatically cleared when switching to a fixed-size shape (circle/square). Supports batch application across multi-selected nodes.
  - **Wholly Visible Context Menus**: All board context menus (nodes, word notes, edges, groups, canvas, and drawing/media popups) are strictly clamped within the viewport and scrollable vertically if needed, ensuring they remain 100% visible on any display size or zoom level without cutting off.
  - **Fit Text & Fit Height**: One-click node boundary auto-fitting (`fit-text.svg`). For sticky notes, the mini toolbar provides **Fit Text to Box** (`fit-text.svg`, scales font size to container) and **Fit Height to Text** (`fit-height.svg`, automatically expands or reduces the note's vertical height to fit text without altering width or font size).
  - **Note Aspect Ratio & Font Scaling Lock**: Toggle button (`aspect-ratio.svg`) in the sticky note mini toolbar (unlocked by default) to lock aspect ratio. When locked, dragging the corner resize handle scales the note's width, height, and font size synchronously in real time, with instant mirror presentation display synchronization.
  - **Note Word Count**: Right-click context menu option and live word & character counter for notes (`sentence.svg`), supporting selection details and multi-note aggregation.
  - **Note Splitting, Merging & Conversion**: Split a sticky note at the cursor into two stacked notes with the initial note's height automatically reduced to the split point. Next to split, click **Merge Notes** (`merge.svg`) to merge notes into one (instant combination when multiple notes are selected with Shift+click, or interactive note pick mode when one note is active, with automatic height refitting, formatting preservation, emoji sticker transfer, and connector rewiring), or convert note text into word nodes via a Neobrutalist options modal (by whole note, lines, sentences, or words).
  - **Word / Node Splitting**: Split a multi-word or single-word node via the context menu button into separate nodes: choose **Split by space** to break phrases into individual words, **Split by letter** to decompose text into individual letter nodes (whitespace stripped), or **Split by character...** to open a compact Neobrutalist popover with quick delimiter chips (`,`, `;`, `:`, `/`, `|`, `-`), custom character input, and a live split preview. Supports single-node execution as well as batch-splitting across all multi-selected nodes.
  - **Dictionary Lookup Integration (`dictionary.html`)**: Instant 1-click word lookup across all active word banks:
    - **Node Right-Click**: Right-clicking any node on the board displays a dedicated Dictionary button (`dictionary.svg`) in both the word relations row and bottom action bar, as well as an integrated header button in the Node Word Card modal (`[Dictionary]`).
    - **Note Text Selection Right-Click**: Selecting any word or phrase in a sticky note and right-clicking displays the selected word in the Note Style header alongside an instant **Dictionary** action button (`dictionary.svg`) and phonetics/translations. An additional Dictionary icon button is provided in the bottom note action bar.
    - **Cross-Window Instant Search**: Queries broadcast in real time across active windows via `BroadcastChannel('cmt-dictionary')`, focusing and updating an already-open Dictionary window with zero reload latency.
  - **Blink / Pulse**: Animated pulsing highlight for active discussion nodes and free-floating notes (`blink.svg`), phase-synced in presentation view.
  - **Rich Hyperlinks**: Direct hyperlinks to web URLs, local files, or Planner lessons.
- **Compact Drawing & Annotation Mode**: Freehand annotations, shape drawing (rectangle, circle, diamond, line, arrow, polygon), and canvas panning organized into 5 compact Neobrutalist dropdowns (**Presets**, **Shapes**, **Colour**, **Line**, and **Eraser**). Features both **Partial** stroke erasing (excising intersected stroke segments in real-time with continuous interpolation and automatic splitting of severed strokes) and **Stroke** erasing (instant deletion upon touching any stroke segment or shape), with an adjustable radius slider and integrated **Hand** mode (shortcut: `H`) for effortless board panning and repositioning.
- **Media Tools & Media Converter Integration**:
  - **Node Context Menu Media Tools**: Right-clicking a Sound Node or Video Node reveals a dedicated Neobrutalist **Media Tools** row:
    - *0.85x Speed*: Generates a pedagogical slow-listening version of the audio track with pitch preservation.
    - *Boost Voice*: Normalizes volume to clarify quiet classroom audio and student voice recordings.
    - *Extract Audio*: Extracts the audio track from a Video Node and automatically creates a new Sound Node placed alongside on the canvas.
    - *Converter...*: Directly launches the full Video & Sound Converter tool with the active media asset pre-selected.
  - **Board Recorder MP3 Podcast & Media Converter Export**: When finishing a live screen or voice recording, the preview modal offers instant **Export MP3 (Audio)** to create lightweight student podcast files and a **Media Converter** button to trim or transcode with custom presets before saving.
  - **Attachment Shelf Quick Convert**: Audio and video assets in the Constellation Attachments Shelf include a **Convert** action button to optimize media formats on the fly.
- **Media Items & Fullscreen Display**: Attach images, background PDFs, video clips, and audio recordings directly onto the board. Images and videos in fullscreen mode strictly maintain their natural aspect ratio (`object-fit: contain`) without stretching or distortion across all screen dimensions.
- **Image Filters & Visual Adjustments**: Right-clicking or opening **Image Style** on any placed image reveals live non-destructive sliders for **Brightness** (0–200%), **Contrast** (0–200%), and **Saturation** (0–200%, with a 1-click **B&W** preset toggle and **Reset** button). Filters update the canvas in real-time GPU-accelerated 60fps without altering original image files, stream in-place micro-messages to secondary presentation displays, persist seamlessly in `.cstz` session files, and are preserved across high-resolution Canvas, WebP, and vector SVG exports.
- **Offline AI Speech Recognition & Whisper Model Manager**: Live voice dictation directly onto the board canvas (<kbd>Ctrl+Alt+V</kbd>) and full audio file transcription in the **Audio Transcript Studio** powered 100% locally by Transformers.js and ONNX Runtime WebAssembly. Features an on-demand **Whisper Model Manager** to select, download, and switch between *Whisper Tiny (Quantized)* (~41 MB, ultra-fast live dictation), *Whisper Base (Quantized)* (~75 MB, balanced everyday accuracy and multilingual speech), and *Whisper Small (Quantized)* (~245 MB, high-accuracy oral exams and podcast comprehension) with live download progress, automatic fallback, and disk cleanup.
- **High-Resolution PNG/WebP Snapshots & Multi-Page PDF Booklets**: One-click PNG snapshot capture with clean framing and metadata. Full multi-page PDF booklet export offers **Export Pages PDF (Vector)** (powered by `BoardExportService` with exact node/note dimensions, font sizes, text alignments, rich HTML/KaTeX `<foreignObject>` rendering, and self-contained base64 embedding of images, pictures, and media widgets without broken image placeholders) and **Export Pages PDF (Snapshots)**. Snapshot PDF and direct **WebP Image** export feature a dedicated Neobrutalist export settings modal allowing teachers to choose page scope (current page vs all pages), output resolution / size scale (`1.0×`, `1.5×`, `2.0×` Retina), and WebP compression quality (slider from 40% to 100% with presets for Compact 65%, Balanced 82%, High 92%, and Lossless 100%), alongside live dimensions and approximate file size estimates. Multi-page WebP exports are bundled into a convenient zip archive, complete with Universal Export destination selection and success popups.
- **Table Support**: Copy/paste HTML or TSV spreadsheet tables directly onto the canvas as draggable, resizable board elements.
- **Board Search & Teacher View Preview (`Ctrl+F`)**: Search across all nodes, notes, table cells, and group titles on the active page or across all pages. Features a split-pane modal with element type filtering, live match highlights with smart centered excerpts, a "Jump to on Board" action (via toolbar button, double-click, Enter, or card jump icon) that smoothly centers, pulses, and selects the board element (selecting matching text in notes and tables without highlighting node text), and an **"Open in New Window"** button (or <kbd>Ctrl+Enter</kbd>) to open the searched item's page in a dedicated, purely read-only teacher window displaying a crisp high-resolution WebP page snapshot with click-to-zoom, clipboard copy, and print/PDF export—completely isolated from and without disrupting or replacing secondary mirrored presentation displays.
- **Page Thumbnails & Context Menu**: Right-click any page thumbnail in the bottom toolbar mini-strip or the full Pages Drawer to open a Neobrutalist context menu: choose **Open page in new window** to open an interactive secondary window navigating directly to that constellation board with multi-layer saving protection (autosave, close saves, and manual overwrites are strictly disabled to protect the primary session; closing the secondary window never closes the active presentation view), choose **Open image in new window** to inspect the page's WebP snapshot in an independent read-only window on the teacher's monitor, or quickly duplicate or delete pages.
- **Student Input Note (beta)**: Allows students to submit short text notes from their smartphones directly onto the board canvas via QR code or URL.
- **Advanced Node & Note Linking & Connection Context Menu**: Right-click (or double-click) any link or arrow to open the enhanced Neobrutalist link menu. Features automatic endpoint-derived link colouring (taking the solid colour if one endpoint is coloured, or dynamically rendering a smooth two-point linear gradient when connecting two differently coloured nodes, notes, or groups), an **Auto** colour reset button with sparkles icon to revert manual overrides, independent label styling (labels remain crisp charcoal or default to solid black `#111111` on gradient links), a multi-row wrapping colour palette with custom hex input, opacity slider (applied exclusively to the line and arrows while keeping labels 100% legible), stroke types (**Solid**, **Dashes**, **Dots**, **Double Line** with single clean arrowhead, **Wavy** cubic Bézier sine waves), routing modes (**Straight**, **Curved** with interactive midpoint arc bend handle, **Step** right-angle orthogonal routing), direction switcher (**None**, **Forward**, **Backward**, **Both**), compact custom terminators (**Arrow**, **Chevron**, **Dot/Circle**, **Diamond**) with per-endpoint colour matching on gradient links, animated marching-ants flow for dashed/dotted lines, label pill background badges, quick relationship presets (*is a*, *causes*, *part of*, *leads to*, *synonym*, *example*), and magnetic docking anchors (North, South, East, West ports) with endpoint reconnect handles across nodes, sticky notes, and groups. Quick <kbd>Ctrl+J</kbd> cross-type linking connects and inherits colours seamlessly across word nodes, notes, and group containers. Commits on close or outside click and cancels on <kbd>Escape</kbd>.
- **Default Link & Connection Customisation (`board-config.js`)**: Configure global default styling for newly created links and node connections directly in the **Customise Board** settings dialog. Customize stroke thickness (in `px`, `pt`, or `mm`), stroke type (**Solid**, **Dashes**, **Dots**, **Double**, **Wavy**), routing (**Straight**, **Curved**, **Step**), default direction (**None**, **Forward**, **Backward**, **Both**), arrowhead terminator shape (**Arrow**, **Chevron**, **Dot**, **Diamond**), default line & label colour, opacity (10–100%), animated flow motion, label pill background badges, and label font size (in `px` or `pt`) with an interactive **Live Preview** box before saving.
- **Mini Action Menu Customisation (`Customise Board → Menus`)**: Choose which quick buttons appear in the **Note hover mini-actions bar** (`.wn-note-mini-actions`), in the **Node hover mini-actions** (reaction emoji dot, quick style preset, quick translate, database star, and linked note toggle), and in the **Node right-click context menu** icon/action rows (`Vocabulary & Relations`, `Actions & Tools`, and `Multi-select Mini Actions`). Toggles apply immediately across all open notes and nodes via lightweight CSS rule injection (`js/board/board-menu-customise.js`) with zero DOM teardown, persist in `BOARD_CONFIG.menuVisibility` (`user/board-config.json`), include per-section **Show All** and **Reset Defaults** actions, and preserve `aiBoard` dev-feature gating.
- **Translate Whole Board Page to New Page (`aiBoard`)**: Available in both the **Board right-click context menu** and the **Board** toolbar tab (`js/board/board-page-translate.js`). Duplicates the current page (preserving positions, styles, colours, edges, shapes, drawings, groups, and media) and translates selected element types (**Nodes**, **Sticky notes**, and **Group titles**) in-place via `TranslateService` with live progress and cancel support.
- **15 Board Entity Animations, Customisation Tab, Reveal Animations & Active Effect Controls (`board-config.js`)**: Apply 15 GPU-composited animations (**Pulse Glow**, **Attention Blink**, **Gentle Float**, **Heartbeat**, **Wiggle**, **Bounce**, **Beacon Ripple**, **Spotlight Aura**, **Shimmer Sheen**, **Tada Callout**, **Inverse Colours**, **Orbiting Point**, **Elastic Pop**, **Pendulum Tilt**, and **Spectrum Glow**) to **Nodes**, **Sticky Notes**, and **Groups** via their context menus/popovers or via custom keyboard shortcuts bound in **Customise Board → Shortcuts & Quick Actions**. In **Customise Board → Animation**, tweak the global animation colour, speed, intensity, default effect, pause-all toggle, **Animation by Object Type** overrides (per-type default/attention effect & duration and reveal effect & duration for Nodes, Notes, Groups, and Image/PDF media), **Reveal Animation** & duration (played automatically across Nodes, Notes, Media items, and Groups whenever a hidden/masked object is revealed, with optional per-object overrides in their context menus/style popovers), double-click attention duration, and **Node & Entity Active Effect** (colour, outline width, glow intensity, animation style, and scope toggle for Presentation/Mirror mode, Main Canvas selection, or both) with a live preview stage and real-time mirror display sync.
- **Premade Library & Reusable Snippets**: Built-in library modal for reusable widgets, templates, callouts, and custom user-saved board snippets, persistently stored in `user/board-library.json` with cross-window live sync. Supports saving single elements or multi-element selections including word nodes, sticky notes, groups, freehand drawings/pen strokes, and geometric shapes (rectangles, ellipses, diamonds, stars, callout clouds, and arrows). Right-click context menus on pen drawings, shapes, sticky notes, nodes, and groups feature dedicated **Save to Premade Library** actions with automatic relative coordinate centering for clean viewport placement upon insertion.
- **Responsive Canvas & Freedom of Movement**: Full unconstrained drag-and-drop movement across the open board canvas without artificial viewport-clamping, ensuring nodes placed on larger displays remain smoothly draggable, editable, and movable without getting stuck when the application window or screen is resized.
- **Snap-to-Align & Multi-Selection Snapping**: Interactive alignment guidelines when dragging nodes, notes, shapes, drawings, and tables, as well as when resizing note width and height, with an on/off toolbar toggle (or hold <kbd>Alt</kbd> to temporarily bypass). When resizing note dimensions, real-time vertical and horizontal snap guidelines align note edges and centers against surrounding nodes, other notes, shapes, drawings, and tables. When multiple nodes are selected and dragged together, snapping is automatically enabled with the top-left element serving as the alignment reference marker, ensuring the entire selection snaps smoothly against surrounding canvas elements while rigidly preserving relative node spacing.
- **Multi-Selection Align & Distribute (Nodes, Notes & Mixed Selections)**: Complete layout alignment (Left, Centre Horizontally, Right, Top, Middle Vertically, Bottom) and distribution (Horizontal, Vertical, Grid alignment) for multiple items on the canvas. The **Grid** distribution smartly identifies rows and columns, ensuring that nodes approximately on the same horizontal line align horizontally and nodes approximately on the same column align vertically while preserving relative structure and preventing overlaps. When two or more sticky notes are selected, right-clicking reveals an **Arrange** row directly inside the Note Style popup featuring direct SVG icon action buttons. The multi-select context menu also provides direct, dedicated button rows for instant one-click alignment and distribution. Full mixed-selection support aligns or distributes nodes and notes together within their shared bounding box, and hotkeys (<kbd>Ctrl+ArrowLeft</kbd> and <kbd>Ctrl+ArrowRight</kbd>) immediately align the selection with complete <kbd>Ctrl+Z</kbd> undo support and secondary presentation display mirroring.
- **Lexical Card Popups & Test Exercise Deep-Linking**: Clicking a `[VOCAB]` badge on any word node opens a rich Neobrutalist lexical card displaying IPA phonetics, definitions, example sentences, and audio pronunciation. Clicking `[TEST EX: #]` deep-links directly into [Test Creator](#test-creatorhtml), automatically navigating to and pulsing the target exercise card. Board dynamically listens to database sync broadcasts (`cmt_data_sync`), instantly refreshing node badges whenever word banks are updated in Manage Database without requiring a page reload.
- **Interactive Quizzes & Learning Games on Board (`[GAMES & QUIZZES]`)**: Dedicated multi-tab Neobrutalist modal in the File and Vocab toolbars to seamlessly integrate learning content onto the Board canvas:
  - **Quizzes Tab**: Browse built-in and custom quiz question sets. Filter by CEFR level (A1–C2), theme, and question type (Multiple-choice, Single-choice, True/False) with Select All / Deselect All, real-time counters, answer previews, and explanation tooltips.
  - **Vocabulary Games Tab**: Select from 8 vocabulary activity modes (*Definition Match*, *Hangman*, *Scrambled Word*, *Word Quest*, *Phonetics / IPA*, *Synonyms & Antonyms*, *Flash Cards*, *Word Search*). Filter words by theme, CEFR level, part of speech, source, or star status with live selection counters.
  - **Grammar & Language Tools Tab**: Select from 7 grammar tools (*Sentence Builder*, *Gap Fill*, *Find the Error*, *Dictation*, *Order Sentences*, *Quote Analyser*, *Role-Playing Game / Werewolf*) with schema-adaptive item previews.
  - **4 Flexible Placement Formats**: Spawns directly on canvas as:
    - *Interactive Launcher Card*: Draggable, resizable widget with activity badges, 1-click **[PLAY IN WINDOW]** deep-link launcher, **[MULTIPLAYER]** quiz host launcher, and an expandable **[PREVIEW ITEMS]** drawer.
    - *Mindmap Cluster*: Central hub activity node linked radially to child question/word nodes inside a styled group container.
    - *Markdown Note Checklist*: Sticky note card with interactive markdown checkboxes (`- [ ] Item`).
    - *Bottom Staging Tray*: Stashes selected items into the staging tray for drag-and-drop lesson pacing.
  - **Deep-Linking & Two-Way Execution**: Clicking **Play in Window** on any launcher card opens [Games](#learning-toolshtml) or [Quiz Player](#quiz-playerhtml) pre-loaded with exact section, theme, level, and word filters.

- **Distant Reading Studio & Novel Character Network**: Comprehensive, offline-first literary and linguistic analysis suite accessible via **Character Network** in the Board toolbar and Novel Search section. Supports books in `user/custom-data/books/` (`.epub`, `.html`, `.txt`, `.xhtml`), pasted text, uploaded `.txt`/`.md`/`.csv` files, and current Board notes:
  - **Character Network & Community Detection**: Scans plain text for character entities and aliases (EN/FR/DE/IT stopwords & honorifics), computes sliding-window/paragraph/chapter co-occurrences, Degree, Strength, Betweenness, Closeness, and Weighted PageRank centralities, plus Label Propagation community detection to color-code character factions on the Board with double-click excerpt inspection.
  - **Stylistics & Readability (Kincaid / LIX / MATTR)**: Computes Flesch-Kincaid Grade Level, Flesch Reading Ease, Kandel-Moles (FR), Gunning Fog, SMOG, ARI, and language-agnostic LIX, alongside Moving-Average Type-Token Ratio (MATTR), Hapax Legomena %, Yule's K, dialogue ratio, sentence-length distribution histogram, and chapter/segment LIX progression curves.
  - **Themes & Narrative Arc**: Performs chunked TF-IDF / RAKE keyphrase extraction, scores curated multi-lingual literary semantic fields (plus custom user-defined themes), plots an offline sentiment/tension narrative arc, computes a Character-Theme affinity matrix, and projects Theme Constellations onto the Board.
  - **Collocations, Idioms & KWIC Concordance**: Extracts statistical bigrams and trigrams ranked by PMI, Log-Likelihood ($G^2$), t-score, and frequency, detects built-in idioms and recurring multi-word expressions, and provides an interactive Key Word In Context (KWIC) concordance viewer with Board cluster projection.
  - **Optional Local AI Report & Export (Dev Feature `aiBoard`)**: When **Developer & Beta Features → AI Studio & Assistants (Board)** is enabled in General Config, **Distant Reading Studio** and **Vocab Search** open an interactive **AI Report** panel with multi-select **Focus Pills** and **Custom Questions** persisted per tool in `user/ai-report-questions.json` (synced across windows), instead of blindly generating a generic summary; both support `.html` and `.md` export via the universal export modal.
  - **AI Report Focus Pills & Persisted Custom Questions (Board, Participation Tracker, Grade Sheet)**: Across **Board** (Vocab Search & Distant Reading Studio), **Participation Tracker** (Group Overview & Selected Student), and **Grade Sheet** (Test Detail, Class Summary, and Compare Classes), AI Report panels present toggleable focus pills and a custom question bar whose questions are saved as reusable pills in `user/ai-report-questions.json`.
  - **Manage Database Distant Reading & Embedded EPUB YAML**: Directly in **Manage Database → Books**, click **Distant Reading** on any `.epub` row to run Characters, Stylistics, Themes & Arc, and Collocations analyses, preview the generated `cmt-distant-reading.yaml` (`cmt-distant-reading/v1`), export standalone `.yaml`, save a copy (`(DR).epub`), or embed the YAML inside the original `.epub` (registered in the OPF `<manifest>` only, untouched by e-readers). EPUB rows with embedded YAML display a `DR` badge, and **Board → Distant Reading Studio** automatically detects and loads that precomputed YAML without re-analyzing the book (with a **Re-analyze** button).

- **Class Data Import (Rosters, Seating Plans & Teams)**: Dedicated Neobrutalist import modal in the top toolbar (`[CLASS DATA]`) allowing teachers to seamlessly bring student and class structures into the Board canvas:
  - **Planner Slot Auto-Filter & Name Resolution**: When a board is linked to a Planner timetable slot, the modal automatically pre-filters the class selector to that specific class with a toggle to show all classes. Student names are automatically resolved to clean human names across all views instead of internal UUIDs.
  - **Name Format Selector**: Choose how student names are displayed and imported across all tabs: **First name**, **Last name**, **First name and last name**, or **Custom name** (custom nickname falling back to First + Initial), with instant re-rendering and persistent preferences.
  - **Class Roster Tab**: Pick any class and select students (with Select/Deselect All) to spawn as mindmap word nodes inside an auto-arranged Class Mindmap Group, as a single Roster Sticky Note card, or staged into the Bottom Staging Tray for on-the-fly drag-and-drop.
  - **Seating Plan Tab**: Select any saved seating plan (from Class Plan) with live room metadata, layout dimensions, and student count previews. Instantly generates desk blocks positioned matching the classroom layout, with options to label desks with student names and group them inside an enclosing Room Group container.
  - **Teams Tab**: Select saved class teams (from Class Management) or generate balanced teams (2–6 teams with reshuffle). Spawns color-coded Team Mindmap Groups on the canvas and/or sets the active Board game teams for the live Scoreboard and turn tracker.

<details>
<summary><strong>Default Keyboard Shortcuts</strong></summary>

| Shortcut | Action |
|---|---|
| `Ctrl/Cmd + S` | Save constellation archive (`.cstz`) |
| `Ctrl/Cmd + F` | Search board words, notes, tables, and groups |
| `Alt + N` | Toggle interactive numbering mode / number selected elements |
| `Alt + S` | Sort selected elements spatially |
| `Ctrl/Cmd + Alt + V` | Toggle voice dictation (speech-to-text) |
| `Ctrl/Cmd + Z` / `Y` | Undo / Redo |
| `Ctrl/Cmd + G` | Group selected nodes |
| `Ctrl/Cmd + ↑ / ↓` | Increase / decrease font size (nodes, whole notes, or selected note text) |
| `Delete` | Remove selected nodes |
</details>

---

### learning-tools.html

Student-facing activity suite featuring interactive vocabulary, grammar, and text games powered by the central word bank and custom databases.

#### Games & Modes
- **Vocabulary Games**:
  - **Flash Cards**: Flip cards on click/tap or hover, choose card count (`6`, `8`, `12`), use **Flip All**, play native TTS audio pronunciation, and inspect full Word Cards.
  - **Definition Match**: Configurable match modes (**Definition**, **Translation**, **Synonym / IPA**), pair count selector (`4`, `6`, `8`), visual error feedback with turn rotation, and per-pair Team Mode scoring.
  - **Hangman**: Dynamic 12-part Neobrutalist SVG gallows/figure scaling to difficulty (`4` to `12` lives), direct physical keyboard `A–Z` letter guessing or full-word entry, and 3-step progressive clues (POS/Theme/Length → Definition → IPA/Translation).
  - **Scrambled Word**: Non-identity Fisher-Yates letter shuffling, **Clear** and **+1 Letter** hint controls, and per-tile green/red positional feedback on check.
  - **Word Quest**: Multi-clue deduction with automatic fallback hints (Synonyms, Antonyms, Category, Letter Pattern) and a live dynamic **Potential Points** badge scaling by clues unlocked.
  - **Sentence Builder**: Reconstruct shuffled sentences with target vocabulary context/definition banners, preserved `"I"` capitalization, **Clear** button, and per-word positional color feedback.
  - **Gap Fill**: Context gap exercises with support for multiple accepted answers (`acceptedAnswers`, displayed in success/reveal modals and presenter preview), contraction normalization (`isn't` ↔ `is not`, `don't` ↔ `do not`, etc.), and 2-step progressive clues (Meaning/Translation → Letter Pattern).
  - **Find the Error**: Spot the error or Rewrite mode (pre-filled with the erroneous sentence for fast editing, **Reset Text** button, and contraction-aware checking).
  - **Phonetic Guess**: Guess words from IPA transcriptions with smart distractor generation (matching part of speech and word length) and Web Speech **Listen** audio playback.
  - **Synonyms & Antonyms**: Multiple-choice or Type mode (with live auto-check on exact match), optional **Definition** context clue toggle, and TTS audio.
  - **Word Search**: Configurable grid directions (**Easy → ↓** vs **All 8** directions), **Hint** button flashing the first letter of an unfound word, and clean single-definition clue lists.
- **Grammar & Text Games**:
  - **Order Sentences**: Drag-and-drop, tap-to-swap, or accessible **Up / Down** arrow buttons with cumulative locking of correct positions across attempts.
  - **Dictation**: Full Web Speech API TTS bar (**Read Full Text**, **Read Current Sentence**, **Stop**, and `0.75x` / `0.9x` / `1.0x` speed control) alongside custom audio files and proportional Team Mode scoring.
- **Tic-Tac-Boom (`lt-tic-tac-boom.js`)**: Team classroom bomb-timer game with a random secret countdown (`min–max` seconds, quick presets, optional hidden exact time), GPU-only CSS visual ticking animations synced to every accelerating tick, selectable **Tick** and **Final Boom** sounds (built-in synthesized presets plus custom audio file uploads with preview), **Teams & Students** roster assignment (reusing global `teams` and `CLASS_GROUPS` with auto-shuffle and manual student entry), per-turn **student loss marking** with undo and round history, a decluttered **Presentation View**, and a customizable **Prompt Card** (defaulting to **Syllable** word-generation mode with `Starts with` / `Contains` / `Ends with` rules, plus **Manual Input**, reusable **Custom Decks**, **Random Letter**, **Disabled** mode, and **AI prompt deck generation** via `SlmService`).
- **AI Studio for Games (`lt-ai-studio.js`, `lt-ai-game-specs.js`, `lt-ai-games.js`)**: Offline SLM-powered generator with one tab per game (Scrambled Word, Hangman, Word Search, Flash Cards, Match, Word Quest, Sentence Builder, Phonetics, Synonyms & Antonyms, Describe & Guess, Gap Fill, Find the Error, Order Sentences, Dictation, plus Fill Missing). Each game has its own **AI Generate** button that opens the studio on that game, asking for count, theme or target words, CEFR level and game options (word length, grammar point, sentences per item, match mode). Output is normalised to the exact schema each game reads, de-duplicated, then loaded with **Play Now** or saved with **Save as file**: choose any file name (or pick an existing custom bank file to append to) in the Custom Banks folder.
- **Team Mode, Class Roster Picker & Timer**: Score tracking across custom teams (2–6 teams) with a **Mark Correct** quick-solve button (in the team banner and floating control dock) to reveal the answer and award points when a team guesses orally, a **Pick Student** randomizer drawn from the active class roster in `class-groups.js` (or from the active team's imported students), global **Mute / Sound** toggle in the top bar, and progressive point deduction timers.
- **Class Management & Participation Tracker Integration (`cm-lt-link.js` / `lt-cm-link.js`)**: When Class Management is open alongside Games, a live link banner offers to connect the game session to the active class slot and import its teams (preserving team names, colors, and student lists). At the end of a game, results can be sent directly back to Class Management and Participation Tracker (optionally awarding `+1` team point to the winning team and logging a `learning-tools` session event).
- **Customizable Scoring & Auto-Reveal on Time Penalties (`lt-scoring-settings.js`)**: Configure **Good answer points**, **Bad answer penalty**, and **Clue penalty** globally via the top-bar **Game & Scoring Settings** modal or per session inside the **Auto-Timer** and **Team Game Settings** modals. Configure **Auto-show clue after N penalties** and **Auto-reveal answer after N penalties** to progressively assist students or disclose answers automatically when timer deductions accumulate.
- **Expanded Pre-Game Rules & Per-Game Defaults (`lt-game-rules.js`)**: Choose match win conditions (**Fixed Turns**, **Target Score Race**, **Time-Attack**, plus **Sudden-Death Tiebreaker**), turn orders (**Sequential**, **Snake**, **Lowest Score First**, **Random**), **Auto-Pick Student**, **Steal Turn**, **Pass Cost**, **Streak / Speed / Clean Sweep** bonuses, **Mercy Floor**, **Countdown** & **Auto-Advance** pacing, named **Pre-Game Presets**, universal modifiers (**Max Wrong Attempts**, **Input Mode**, **Deck Lock**), and per-game defaults across Hangman, Match, Word Quest, Scramble, Word Search, Describe & Guess, and Quiz.
- **Per-Team Session Statistics (`lt-team-stats.js`)**: Tracks **Good Answers**, **Wrong Answers**, **Accuracy %**, **Clues Used**, **Best Streak**, **Time Penalties**, and **Average Response Time** per team—displayed inline on the scoreboard, in a mid-game **Session Stats** modal, and in the **Game Over** summary with **Best Accuracy** / **Top Streak** badges and **CSV / HTML** export.
- **60fps Animations & Web Audio Sound Packs (`lt-animations.js`, `lt-audio-fx.js`)**: GPU-composited (`transform`/`opacity`) overlay styles, confetti bursts, wrong-answer shakes, streak popups, and turn transitions, paired with 4 synthesized Web Audio sound packs (**Classroom Chime**, **Classic Arcade**, **Quiz Show**, **Minimal**), master volume control, and per-event sound customization with live preview.
- **Presentation Mode & Smooth Sync**: Detached second-screen presentation window using lightweight `requestAnimationFrame` timer micro-messages (`lt-timer-tick`) for 60fps synchronization without full DOM rebuilds.
- **Multiplayer Quiz (beta)**: Live classroom quiz host (Local WiFi or External relay) with an automatic offline LAN Join URL fallback card when offline.
- **Export Standards**: Word list (CSV/JSON) and Constellation PNG exports integrate with the Universal Destination Picker (`saveExportWithDestination`) and `showExportSuccessPopup`.

---

### manage-database.html

Centralized content, curriculum, and assessment database editor supporting multi-language translations and pedagogical frameworks.

#### Features
- **Dual Architecture (Learning Content & Assessment/Curriculum)**: Unifies 14 database types across learning activities (Word Banks, Quotes, Dictations, Grammar, Gap Fill, Error Banks, Sentences, Stories, Quizzes) and curriculum/evaluation structures (Competences & Descriptors, Lesson Phases, Evaluation Criteria, Grading Scales, Observation Chips).
- **Competences & Descriptors Editor**: Catalog official curriculum standards with codes, domains, CEFR proficiency levels (A1–C2), grade levels, and sample tasks feeding directly into Competence Portfolio and Lesson Creator.
- **Evaluation Criteria & Interactive Competence Picker**: Configure assessment rubrics with min/max points, intervals, point coefficients, discrete performance thresholds, qualitative grade level descriptors (e.g. `6: Excellent`), and grade accent colors (e.g. `6: #166534`). Rendered as stylized badge chips and color swatches in the table with inline multi-line editing (<kbd>Ctrl</kbd>+<kbd>Enter</kbd>) and clean export support across HTML, Markdown, PDF, CSV, and XLSX. Directly link criteria to curriculum standards using the built-in Competence Picker modal with live domain, level, and year filters.
- **Criteria ↔ Competence Linkage Conduit (`[LINKS]` Button)**: Every evaluation criterion features a dedicated `[LINKS]` action button summoning the Universal Link & Tag Modal (`TagLinkModal`). Linking an evaluation criterion to competence standards (`cmt:criterion:...` ↔ `cmt:competence:...`) creates an automatic scoring conduit across tools, automatically mapping criteria evaluations in Grade Sheet to curriculum standard masteries in [Competence Portfolio](#competence-portfoliohtml).
- **Universal Entity Linking & Tagging across all 15 Databases**: Full cross-linking and tagging support across all 15 database types (Word Banks, Quotes, Dictations, Grammar, Gap Fill, Error Banks, Sentences, Stories, Quizzes, Competences, Phases, Criteria, Scales, Personalised Chips):
  - **File Links & Tags**: Dedicated toolbar button (`[FILE LINKS: N | TAGS: M]`) to link entire database files to external documents, lesson plans, planner slots, board sessions, and student groups.
  - **Record-Level Links & Tags**: Direct `[LINKS]` button on every data row in Table View, inline link-count pills on wordbank rows, chip links in Chips View, right-click row context menu (`Tags & Connected Items`), and inside the Edit Record Inspector modal. Wordbank records use file-scoped URNs (`cmt:wordbank:<file>#<id>`) alongside concept aliases (`cmt:vocab:<word>`), with automatic `LinksService.registerEntity()` on save, `removeLinksFor()` on delete, and live `cmt-links-changed` sync. Supports deep-link navigation and prepopulation (`?type=wordbanks&action=new&word=...&level=...&theme=...&classId=...&plannerEntryId=...`) with automatic bidirectional link creation on save.
- **Cross-Suite Word Reverse Lookup (`[USAGE]` Button)**: Every vocabulary row includes a `[USAGE]` button opening a Neobrutalist reverse-lookup modal. Queries `LinksService` direct links and tags, and scans saved constellation mindmaps in `user/mindmaps/`, exams in `user/tests/`, lesson plans in `user/lesson-plans/`, Document Editor files in `user/doceditor/`, and cached cross-suite banks (`quotebanks`, `storybanks`, `dictations`, `gapfillbanks`, `errorbanks`, `sentencebanks`, `quizzes`) using whole-word boundary matching, with one-click navigation to jump directly to the target resource.
- **Clickable Relational Chips & Cross-Tool Bridges**: In wordbank Table View, `synonyms`, `antonyms`, `hypernym`, `hyponym`, `otherForms`, and `root` render as interactive chips showing whether the target word exists in loaded banks (`is-found`) or is missing (`is-missing`), opening a preview/jump popover with one-click **Create stub** for missing entries. Batch actions also include **Send to Board**, **Practice in Learning Tools**, **Use in Test Creator**, and **AI Check** (under `aiDocumentWordbank`) with a **Flagged only** filter and correction popover.
- **Grading Scale Models**: Define scale conversion models (e.g. Swiss 1–6, French 0–20, Percentage, Letter grades) with score thresholds (e.g. `6: 90`, `5.5: 80`) and color bands for Grade Sheet and Oral Marking. Rendered in the table as threshold badges (≥ 90%) and color swatches with full inline and modal multi-line editing.
- **Lesson Phase Templates**: Store pedagogical lesson blocks with duration, interaction patterns (Whole Class, Pair, Group, Individual), and dual teacher/student action plans for Lesson Creator.
- **Personalised Observation Chips & Custom Sections**: Create themed qualitative observation feedback chips organized into top-level **Sections** (e.g. *Good points*, *To improve*, *Action Plan*, or custom user sections) and **Categories** with customizable **Section Colors** (using the color picker or palette presets) and seamless switching between Table View and hierarchical Visual Chips View.
- **Custom Badges Database & Class Management Sets**: Manage distinct custom badge sets (saved in `user/custom-data/badges/`) to power student participation tracking in **Class Management**. Define custom emojis or text badges (up to 8 characters), names, positive/negative connotations, score coefficients, scopes (Individual, Team, Both), and display behaviors (inline on roster cards, hidden, or strike-through on award). Create new files with one-click seeding from default badges and assign dedicated badge sets per class.
- **Class Modes Database & Presentation Sets**: Curate and manage custom working mode collections (saved in `user/custom-data/modes/`, Desktop target `customModes`) to drive student presentation overlays and timer shortcuts in **Class Management**. Define mode name, icon (emoji or SVG symbol), numeric keyboard shortcut (1–9), display title, subtitle, font size/color (with automatic contrast-aware resolution for light and dark backdrops), element animations (Pulse, Float, Bounce, Rotate, Shush particles, Speech bubbles) and 15 GPU-composited ambient background animations (Slow Gradient Shift, Shimmering Dots, Aurora Waves, Floating Geometric Shapes, Breathing Halo, Water Ripples, Starfield Twinkle, Soft Lava Blobs, Gentle Confetti Drift, Warm Horizon Glow, Falling Leaves, Falling Snow, Spring Prairie, Summer Flower Field, Water Flowing Through Pebbles), and background soundscape (None, White Noise, Binaural Beats, Custom Audio file) with volume controls. Create new files with one-click seeding from standard default modes (Quiet, Talk, Group), configure per-class mode sets, and enjoy instantaneous cross-window live sync via `cmt-modebanks`.
- **Class Roles Database & Per-Class Role Sets**: Curate and manage custom classroom role sets (saved in `user/custom-data/roles/`, Desktop target `customRoles`, managed via `RoleSets` in `js/shared/role-sets-service.js`) to power student and team role assignment in **Class Management**. Define each role's title (`role`) and expectations (`explanation`), seed new role files from `config.js`, assign default or per-class role sets in **Class Management → Settings → Roles** (or copy `config.js` roles directly to a new file), and enjoy live cross-window synchronization via `cmt-rolebanks`.
- **Multi-Language & Rich Lexical Schema**: Stores `id` (auto-assigned UUID), `sense`, English/French/German/Italian translations, `register`, `region`, `domain`, `collocations`, `falseFriends`, `commonMistakes`, `teachingNotes`, and optional `occurrences`, `percentage`, and `percentile` word-frequency fields; active UI language automatically selects the appropriate column.
- **Complete Import Modal & Document-to-Wordbank Wizard**: Clicking **File → Import** opens a unified Import Modal linking to the **Document-to-Wordbank Wizard** (extracting words from `.epub`, `.pdf`, `.html`, `.txt`, and `.md` files with optional **Passage Selection** by start/end marker strings, a unified live-updating **Options & Preview** view that refreshes statistics and matched words on every option change, tiered common-word & conjugated-verb lists, plural/inflection folding or filtering, custom pattern rules (`*suffix`, `prefix*`, `/regex/`), existing-wordbank exclusion, frequency/percentile range filters, percentage, percentile, and example sentences into a wordbank `.js` file; plus **Combine Roots** and the optional `aiDocumentWordbank` dev feature featuring **Find by Topic (AI)** two-pass topic-to-book scanning with follow-up suggestions, batched **Rank Book Words (AI)**, and **Combine Roots (AI)**), the **AI Book Word Finder** quick card, the full **Import Tool** (`import-tool.html`, pre-targeted to the active database type), **Merge Files**, and **Data Studio**.
- **Multi-Selection Filter Bar Dropdowns**: All categorical filter dropdowns in the toolbar (such as Level, Part of Speech, Theme, Category, etc.) support multi-selection with custom Neobrutalist checkbox menus. Enables multi-attribute OR filtering within fields and AND filtering across fields, with live count badges, "Select All" and "Clear" quick buttons, interactive search filtering for long option lists, and full export synchronization.
- **Productivity, Batch Editing & Element Prefix/Suffix**: Deduplication (`Remove Dupes`) to clean redundant entries, **Assign Missing IDs** (`Data → Clean & Verify`) to generate unique persistent UUIDs (`wb_`, `dic_`, `gram_`, `story_`, `ref_`, `test_`, `comp_`, `phase-`, `rtpl_`) for legacy records missing an `id` across loaded files, batch multi-record selection (`Ctrl+A` / `Cmd+A` to select all visible items on the current page) and schema-driven editing across all fields of any batch-supported database (strings, multiline text, numbers, booleans with *Keep existing / True / False*, array/list fields with *Add / Replace / Remove* modes, objects, and custom columns), dynamic **ID & Code templating** (`{n}`, `{0n}`, `{00n}`) for bulk identifier restructuring, dedicated **Prefix & Suffix** bulk utility for any text or array field, schema-driven **Clear Fields** checkboxes inside the Batch Edit modal to empty any selected columns across multiple records at once, copying/moving across files, and a customizable `AI Prompt` modal tailored for LLMs across all 18 database types (with quick topic, count, CEFR level, extra instructions, live editing, and per-type saved custom defaults).
- **Batch Autofill Across Databases**: Simultaneously scan and populate missing definitions, translations (French, German, Italian), IPA phonetic transcriptions, synonyms, antonyms, examples, and custom fields across dozens or hundreds of entries at once. Works on explicitly selected records (`S.batchSel`) or across all visible filtered rows. Features granular field selection checklists, candidate completeness scoring (intelligently selecting the richest database match for each term), overwrite policies (*Fill empty only* vs. *Overwrite all*), array merge policies (*Merge unique*, *Replace*, *Fill if empty*), and a live in-memory scan preview calculating match counts before executing atomic file saves to disk. For AI-backed batch runs (`hybrid` / `ai_only`), a **Pause / Resume** workflow checkpoints modified files every 5 updated records and persists the chosen options and remaining queue to `user/mdb-batch-autofill-state.json` (with `localStorage` fallback via `mdb-batch-autofill-store.js`) so you can safely resume after closing or restarting the app.
- **Word Root Merge & Word Family Connection (`word-root-merge.js`)**: Merge or connect wordbank entries sharing the same root or morphological stem from three entry points: **Batch → Merge / Connect by Root…** (for 2+ selected rows), **Tools → Find Root Families** (auto-detects candidate root/stem groups across loaded wordbanks), and **Merge / Connect…** inside the Edit Record modal. Supports both **Merge into one record** (combines fields, moves secondary words into `otherForms`, and removes duplicates) and **Connect as word family** (keeps entries separate, links them via a shared `root` / `rt` field, and selectively syncs checked fields and `otherForms` cross-links).
- **Derived Lexical Graph Index & Synonym/Link Scanner (`js/shared/lexical-graph.js` & `js/manage-database/lexical-graph-modal.js`)**: Builds a read-only in-memory lexical graph across loaded wordbanks (`synonyms`, `antonyms`, `hypernym`, `hyponym`, `otherForms`, `root` plus reverse edges) without duplicating data. Enhances relational chip popovers with **Mentioned by (reverse links)**, **Indirectly related (2-hop synonyms)**, and **Send 2-hop cluster to Board**; adds **Tools → Synonym & Link Scanner** to surface asymmetric links and unlinked pairs sharing 2+ synonyms with explicit one-click linking; and adds **Batch → Send Cluster to Board (2-hop)** to export connected vocabulary neighborhoods.
- **Smart Multi-List Analysis & Merge (`list-merge-analyzer.js` & `list-merge-modal.js`)**: Accessible from **File → Merge Files** (and the Import Modal), provides a two-step **Select Lists → Analyze & Resolve** workflow across multiple loaded lists. Automatically classifies exact duplicates (auto-deduplicated), same-word/same-sense overlaps (splitting complementary additions from field-level conflicts with interactive side-by-side value picking), same-word/different-sense entries (kept separate by default or optionally merged), and cross-list root family overlaps. Includes one-click **Auto-merge Complementary**, optional **Analyze Conflicts with AI** (via local `SlmService`), and a non-destructive default that keeps original source files intact unless the user explicitly opts in to deleting them.
- **Verify Database Workbench (`db-verifier-store.js`, `db-verifier-content.js`, `db-verifier-engine.js`, `db-verifier-modal.js`, wrapping `schema-verifier.js`)**: Replaces the old Verify Schema shortcut under **File → Verify Database…** and **Tools → Verify Database…** with a live pending-issue count badge and a persistent JSON log at `user/database-verification-report.json`. Combines tiered schema validation for all database types with pluggable deep content checks (starting with Word Banks: control chars, whitespace, placeholders, suspicious all-caps, repeated words, missing IPA delimiters, missing translations/definition/`partOfSpeech`, duplicate word+sense, and bounded Levenshtein cross-reference typo hints). Re-scans use deterministic fingerprints to preserve `ignored` items, auto-mark vanished `pending` issues as `fixed`, and reopen regressions. Runs non-blocking automatic checks on record creation/edit and file import/merge, and provides a full workbench modal with filters, inline field editing, one-click **Apply Fix**, **Fix All Safe**, **Mark Fixed / Ignore / Reopen**, **Jump to Record**, **Scan External File**, and **Export Report**.
- **Database Last-Modified Timestamps**: Every saved `.js` database file includes a backwards-compatible `// lastModified: <ISO>` header comment alongside filesystem `mtimeMs`. File pills display a compact `.pill-mtime` date badge and full localized tooltip updated in-place on save.
- **Offline AI Generation Studio & Smart Autofill (Phase 2 SLM)**:
  - **✨ AI Studio Toolbar Action, Teacher Presets & Live Worker Status**: Dedicated toolbar studio launcher opening a Neobrutalist studio modal powered by local offline Small Language Models (SLM) via `window.SlmService` (SmolLM2 360M Ultra Fast, Qwen 2.5 0.5B Fast, 1.5B Balanced, 1.8B Deep) with multi-threaded WASM SIMD execution. Includes one-click **Teacher Presets** (`SlmService.getTeacherPresets()`) and a live **Worker Status** banner (`SlmService.mountStatusBanner()`).
  - **Topic / Concept Generation**: Generate 1 to 20 brand new educational database records by specifying a topic, CEFR level (A1–C2), and optional pedagogical guidelines (e.g., British spelling, irregular verbs, teen context).
  - **Extract from Text**: Paste reading passages, transcripts, or notes to automatically extract vocabulary, gap-fills, quiz questions, or grammar points conforming strictly to the active database schema.
  - **Live Generation HUD & Metrics**: Real-time elapsed timer, estimated remaining time, token generation rate (tok/s), and immediate abort support (`SlmService.abort()`).
  - **Interactive Verification & Inline Edit Table**: Review generated records before insertion with select all/deselect all controls, inline editable cells to tweak fields on the fly, and atomic appending to the selected target file.
  - **Add Record Modal Integration**: Supports **Single** entry, a **Word List** tab for Word Banks (enter or paste words with a selectable separator — auto, new line, comma, semicolon, space, all, or custom delimiter — plus one-click website HTML word extraction, live count, and optional duplicate skipping), **Bulk JSON** import, and **Generate with AI** embedded directly inside the Add Record dialog for fast, frictionless content creation without leaving the form. Same separator selector and website HTML word reader are also available in the **Quick Word List Creator** modal.
  - **Field-Level Database Check & AI Suggestion**: Granular **Check Database** (`search.svg`) and `[✨ AI]` sparkle buttons next to individual text, textarea, and translation fields to fill a single field from matching local database entries or autocomplete/regenerate it with AI on demand.
  - **Persistent AI Autofill Progress Popover**: Whenever AI runs for single-field, form, row-context, or batch autofill, a floating Light Neobrutalist popover (`#mdb-ai-progress-popover`) stays visible in the bottom-right corner displaying the active operation, target record/fields, elapsed timer, token rate, live streamed output preview, and **Pause / Resume / Cancel** controls (persisting paused batch jobs across restarts).
  - **Hybrid Row Autofill**: Right-click row context menu autofill seamlessly marries local database cross-matching with local SLM AI fallback to fill incomplete records with clear provenance badges.
- **Universal Colour Picker & Grade Colour Editors**: Whenever fields contain colours (hex color codes, color keywords, `chips.color`, `modebanks.textColor`, or custom color columns), an interactive Light Neobrutalist colour picker is automatically enabled with native `<input type="color">`, uppercase monospace hex input, two-way live sync, and an 8-swatch classroom preset palette. For multi-grade structured fields in Criteria and Scale models (`colors`), an integrated grade-by-grade visual palette panel allows picking individual grade colors with real-time two-way synchronization to the underlying textarea and a 1-click **Traffic Light Gradient** preset to colorize grading bands.
- **Custom Columns with Disk Persistence**: Add custom columns to any of the 15 database types (Text, Multiline, Number, Boolean, List/Tags, or Color Picker) with automatic persistence to disk across all loaded files (`Desktop.saveText()` / `saveFile()`) and local schema definitions so newly created or imported records inherit the fields. Includes a header column management menu (`⋮`) for auto-fitting, resetting width, and deleting custom fields.
- **Direct In-Cell Spreadsheet, Colour Picking & Multiline Markdown Editing**: Double-click any data cell (or single-click boolean flags) to edit directly in the table with full spreadsheet keyboard navigation (`Enter` to save, `Tab` / `Shift+Tab` to advance across cells, `Escape` to cancel). In-cell editing on colour fields seamlessly provides an inline colour picker alongside the text input, while table view renders tactile visual colour swatches. Multiline text fields (`isLong`) in the Edit Record inspector feature a live **Write / Preview** toggle tab with full Markdown rendering (`**bold**`, `*italic*`, lists, headers, code, blockquotes). Changes persist immediately to disk without tearing down the DOM (`smooth-dom-sync`).
- **Draggable & Auto-Fitting Column Resizing**: Grab and drag header dividers with 60fps fluidity (without triggering column sorting), double-click dividers to auto-fit to cell content, and enjoy persistent column widths stored per database in local configuration.
- **Row Density Toggle & In-Place Row Expansion**: Switch instantly between **Compact** (default, 2-line cell clamp with bounded bullet lists and single-line tag previews), **Comfortable** (3-line clamp), and **Full** (unclamped) table row densities via the Light Neobrutalist segmented toggle in `#top-row` (persisted in `localStorage`), or click the per-row expand button (`chevron-down`) to expand or collapse an individual record in-place without rebuilding the table.
- **Right-Click Quick Context Menu**: Right-click any row in Table View or chip in Chips View to summon a Neobrutalist popup menu providing **Edit** (opens full record inspector/editor), **Autofill** (cross-database search matching identical terms to automatically suggest and populate missing definitions, translations, and metadata directly onto the record with instant disk saving), **Copy to other file** (opens file destination selector with optional move), **Duplicate** (creates an instant in-place copy with updated identifiers), and **Delete** (with confirmation safeguard).
- **Multi-Format Exporting, File Name Prompt & Universal Export Modal**: Export to CSV, vector PDF, styled editable HTML table, **Interactive & Filterable HTML Explorer** (standalone offline web viewer featuring dynamic cascaded multi-column faceted filtering, live candidate counts, search, dual **Cards / Tables** view switcher with shared-title table grouping where items sharing the same title appear on separate rows of dedicated Neobrutalist tables, and interactive sorting on all table columns), GitHub-flavored Markdown (MD), Excel (XLSX), and Word (DOCX). Selecting an export format launches a column toggle picker followed by the Universal Destination Modal, allowing teachers to customize the output **File Name** before saving and select their destination: direct quick-save to the **Print Folder (`user/to-print/`)**, custom file browser location, or **Document Editor** (for HTML and Markdown, saving directly into `user/document-editor/docs/` and opening Document Editor immediately). Multiline markdown fields are rendered as formatted HTML across both HTML tables and vector PDF prints. Standard exports saved to disk trigger `showExportSuccessPopup` providing one-click **Open File**, **Open Folder**, and **Open with Document Editor** actions with clean semantic CSS classes and zero repetitive inline styles.
- **High-Speed Folded Search Indexing & Scope Filtering**: Engineered with principles from Dictionary, including pre-computed diacritic-folded search tokens (`_fSearch` and `_fKey` with `normalize('NFD')`), debounced input handling, zero-copy record referencing in `getDisplayRecords()`, an integrated **Search Scope** selector (*All fields* vs. *Primary term (fastest)*), and stable `<thead>` DOM preservation. Database scanning runs near-instantaneously without layout thrashing, with a default page size of 100 (customizable to 50, 200, 500, or All) and persistent preference memory.

---

### grade-sheet.html

Grade and assessment tracking spreadsheet supporting custom evaluation criteria, scale models, and drag-and-drop test management.

#### Features
- **Streamlined Navigation & Direct Student Access**: Top breadcrumb tabs (`Overview › Class Summary › Test Sheet`) preserve active class/test context and scroll position when stepping back, and `Compare Classes` returns to the previous screen. In **Class Summary**, clicking a student's name or semester/year average cell opens their individual report modal directly (with quick scope pills for `Full Year`, `Sem 1`, `Sem 2`, and `Test`), while clicking a test grade cell opens the student grading modal in place without leaving Summary. In **Test Sheet**, clicking anywhere on a student's row opens their grading modal with **Prev/Next student** (auto-save) and one-click **Test Report** / **Semester Summary** buttons.
- **Finish Semester, Completed Badges & Participation Grade Freeze**: In **Class Summary → Manage Class → Finish Semester…**, teachers can finalize `Term 1` or `Term 2` (or reopen it later), displaying **Completed** / **Final** badges on class cards, Summary headers, and Test sheets while automatically running a final sync and freezing any live-linked Participation Tracker tests. Individual linked participation tests can also be frozen (**Sync Final & Freeze**) or unfrozen from the `#test-participation-badge` modal; frozen tests stop all automatic Participation Tracker updates while keeping manual teacher score adjustments allowed.
- **Class Summary, Test Sheets & Correction Time Stats**: Track student grades across test slots (T1–T8), with per-student **Rank** and midpoint **Percentile** (`((below + 0.5 × tied) / N) × 100`) columns in both Class Summary and individual Test Sheets. Auto-calculate averages based on weighted coefficients or fixed percentages. In the class test view, the bottom statistics footer displays comprehensive metrics including Class Mean, Median, Std Deviation, Pass Rate, and correction duration metrics in compact unit format without spaces (e.g., `1h25m30s`, `1m30s`, `45s`), displaying both **Mean Time** on the mean row and a dedicated **Total Time** row summing correction duration across the entire class.
- **Clickable Column Sorting (`js/grade-sheet/gs-table-sort.js`)**: In both **Class Summary** and **Test Sheet**, click any column header (or its compact arrow button on test-link and criterion headers) to cycle `ascending → descending → default roster order` in-memory. Rows reorder in-place while keeping summary/test statistics rows pinned at the bottom, missing values always sort last, and clicking test links or criterion titles preserves their open/edit actions.
- **Undo / Redo History Stack (`js/grade-sheet/gs-history.js`)**: Bounded per-test history stack (up to 50 actions) with **Undo** / **Redo** toolbar buttons and `Ctrl+Z` / `Ctrl+Y` (`Ctrl+Shift+Z`) shortcuts inside **Test Sheet**, updating modified rows in-place and syncing summaries and stats automatically.
- **Inline Rapid-Entry Mode (`js/grade-sheet/gs-inline-entry.js`)**: Optional **Rapid Entry** toggle pill in **Test Sheet** (`#gs-test-filter-bar`) that mounts compact numeric inputs directly inside criterion cells for fast keyboard grading (`Tab` / `Shift+Tab` across criteria, `Enter` / `ArrowDown` / `ArrowUp` across students), with max-point validation, live grade/rank updates, undo integration, and debounced auto-save.
- **At-Risk / Trend Filters & Inline SVG Sparklines (Class Summary)**: Smart filter pills (`All`, `Below Passing`, `Dropping Trend`, `Missing Test`) using the auto-derived pass threshold, plus a sortable **Trend** column rendering compact Light Neobrutalist inline SVG sparklines and directional arrow icons per student.
- **Keyboard Shortcuts Modal & Navigation**: Populated `?` shortcuts dialog covering `Alt+1–4` tab switching, `Ctrl+F` search focus, `ArrowUp`/`ArrowDown`/`Enter` row navigation, Rapid Entry keys, `Ctrl+Z`/`Ctrl+Y` undo/redo, and `Escape` dismissal.
- **AI Test Report & Instant Summary (`js/grade-sheet/gs-ai-report.js`)**: In **Test Sheet** view, click **AI Report** to generate a structured bullet-point analysis covering class performance (average, median, min/max, pass rate), criteria points distribution (strongest and weakest criteria), recurring custom observation chips, and actionable teaching recommendations. Streams live from the built-in offline `SlmService` (with an **AI** status marker in the header nav opening AI Studio) or falls back to an instant deterministic template when no model is loaded. The preview modal supports **Edit Markdown**, **Save to Test** (`config.aiReport`), and exports to **Markdown (`.md`)** (with **Open with Document Editor**), **Semantic HTML (`.html`)**, and **PDF (`.pdf`)**.
- **Correction Activity Statistics & Interactive Timeline (Under All Tests)**: Directly beneath the **All Tests** panel on the Classes overview screen (`#all-tests-stats-panel`), a dedicated Light Neobrutalist statistics & timeline panel tracks per-student correction timestamps (`student.correctedAt`, updated on latest grade/criteria edits and cleared on point reset) across all classes and tests:
  - **KPI Summary Strip**: Shows **Corrected Today** (with logged time), **Unmarked Exams** (total remaining student copies across taken tests with pending/overdue test counts), **Estimated Time Left**, **Overall Marking Progress**, and **Daily Pace & Peak Day**.
  - **"Corrected This..." Period Cards (Day / Week / Month / Year)**: 4 interactive cards summarizing students corrected, time spent, average time per student, and tests touched/completed for the current Day, Week, Month, and Year; clicking any card filters the timeline to that period.
  - **Pending / Unmarked Exams Quick-Jump Strip**: Clickable chips for each test with remaining unmarked copies (showing remaining count, ETA, and deadline/overdue status) for 1-click navigation to the test sheet.
  - **Interactive Canvas Timeline**: Features stacked class-colored daily bars with optional cumulative progress and average pace lines, an **Intra-day Hourly** drill-down view, hover tooltips, clickable day detail strips, range/class filters, and **PNG / SVG** exports (`showExportSuccessPopup`).
- **Scoring Progress, Time Estimates & Remaining Students Panel**: When scoring individual tests in the student modal, a sticky Light Neobrutalist progress strip tracks completion with a visual progress bar, percentage, scored count, and an estimated time remaining (ETA) dynamically computed from the live average correction time of the class. Clicking the **Remaining Students** chip opens an anchored popover listing all unscored students with one-click direct jump navigation and an **Exclude** toggle (for excused absences or exempted students). Right-clicking any student row in test view provides a **Mark as absent** / **Mark as present** toggle, automatically excluding absent students from the remaining countdown, displaying a distinct `ABSENT` badge on their row, and broadcasting live absence updates across the suite to synchronize with active Exam Sessions in [Class Management](#class-managementhtml). A test-header configuration chip (`chip-scoring-progress`) also provides direct test-level progress tracking.
- **Correction Deadlines & Upcoming In-App Reminders**: Configure correction deadlines and target times directly in **Test Options** (`#topt-info-deadline`) with an automatic offset rule (**X days after test date**, defaulting to **13 days**) that auto-computes the target date as soon as the test date is scheduled, quick preset buttons (`+3 days`, `+1 week`, `Clear`), live pacing recommendations (e.g., `≈ 4 students/day`), and automatic planner integration (`_gradeRef`/`gsLink`). In the **Launcher**, active deadlines and upcoming agenda entries automatically resolve human-readable class titles across grade files, master rosters, and planner schedules (avoiding raw internal UUIDs in `sb-meta`) and merge into the **Upcoming Events** list with visual completion progress bars, remaining counts, urgency badges (*Overdue*, *Due today*, *{n}d left*, *Snoozed*), one-click navigation to the test in Grade Sheet, and a right-click context menu allowing teachers to snooze reminders until tomorrow or for 3 days.
- **Playful Scoring Motivators & Milestone Feedback**: Features encouraging, playful feedback lines that rotate dynamically as teachers grade (starting out, 25%, 50%, 75%, final stretch, and test completion), acknowledge fast scoring streaks, and provide encouraging pace reminders for upcoming deadlines. After each student is scored, a compact Light Neobrutalist encouragement popup (`gs-celebration-popup mini`, with the remaining count) appears briefly; scoring the last student shows the larger **correction-complete popup**. Both auto-dismiss. Teachers can toggle motivators (and the popups) on or off and customize every phrase via the dedicated **Cheerful Correction Words** section in **General Config** (with **Edit mode** to edit/hide/revert defaults, **Add mode** to add custom phrases per milestone category, random preview, and reset to defaults, persisted in `user/app-settings.json` and `localStorage`).
- **Student Modal with Real-Time Auto-Saving, Markdown Notes, Multipliers & Compact Chips**: When inspecting or grading an individual student, every modification (adjusting criterion points/sliders/notches, selecting rubric sentence chips, toggling observation chips, typing comments, editing observation section labels, or entering grade overrides) is automatically saved to storage in real-time, instantly synchronizing background test sheet rows, class statistics, and summaries. Both qualitative observation notes and criterion comment fields support live Markdown formatting with a **Write / Preview** toggle (`**bold**`, `*italic*`, lists, code, quotes). Custom observation chips feature an ultra-compact, high-density Neobrutalist styling (`padding: 2px 6px; font-size: 0.71rem;`) across both the application UI and report exports. Observation chips feature interactive multipliers (left-click increments `x2`, `x3`; right-click decrements/removes), secondary notes/comments (via Shift+Click or clicking the attached comments note badge) that open a Light Neobrutalist note dialog allowing teachers to attach personalized comments to any selected chip (formatted cleanly as `chip text: added comment` across all report cards, exports, and printable summaries).
- **Copy / Move & Clear Student Test Data**: If a teacher accidentally scores or edits the wrong student, both the **Student Modal** footer (`Copy to student...` / `Clear`) and the test row context menu (`Copy / move to another student...` / `Clear all scores & notes`) allow copying all test data (grade, override flag, criteria points/comments, observation notes & checklists, correction time, timestamp, and absence state) to another student in the same class—with an overwrite warning when the target student already has data and a default-checked **Clear source student after copying** option.
- **Per-Criterion Marking Decisions, Cohort Matching & Criteria Database Sync**: In the student grading modal's Criteria Table, scoring decisions are displayed in small font directly beneath each criterion name as an organized vertical micro-list, in addition to the interactive `[+]` / `[? N]` button in the first column. Clicking any inline decision rule immediately stamps it into the student's criterion comment box with a toast confirmation. Clicking the `[+]` / `[? N]` button opens an anchored Light Neobrutalist popover with an editable numbered list of scoring guidelines, acceptable alternative answers, and penalties. Features Up/Down reordering, deletion, and a 1-click **➔ Comment** shortcut to stamp rules directly into the student's criterion comment box. All changes made in the popover instantly synchronize with the inline micro-list in real-time. All scoring decisions are persisted in the Evaluation Criteria database (`user/correction-criteria.js` or custom criteria banks) both inside the criterion record (`scoringDecisions`) and under top-level `SCORING_DECISIONS`, indexed by `classTitle` and `testName`. In **Manage Database** (`manage-database.html`), a dedicated **Scoring Decisions** column automatically displays for the Criteria database with interactive tags showing rule counts and full guideline tooltips. When grading parallel classes, an intelligent **Cohort Matching** algorithm links and synchronizes decisions across classes and tests sharing the same test name, academic year, semester, and test date within a 10-day window (indicating `Cohort sync with Class Name` in the popover header and styling inline rules with cohort blue accents). Duplicating tests directly synchronizes and transfers marking decisions via the `[Marking Decisions]` chip in the duplicate modal.
- **Top 10 Most Frequent Observation Chips & Best 5 per Section Summary**:
  - **Class Summary View**: Dedicated collapsible Light Neobrutalist card directly above the summary matrix table with a mode switcher allowing teachers to toggle between **By Section (Top 5)**, **Overall (Top 10)**, or **All Views**. Each chip includes occurrence count badges, distinct student counts with informative tooltip titles (`X students (Y% of class)`), and category badges.
  - **Test Sheet View**: Interactive card placed directly underneath the Test Configuration chips bar summarizing the top observation chips used in that test, with separate Best 5 per section blocks color-coded by section kind and category, occurrence usage tallies, and student percentages.
  - **Compare Classes (Cohort Analytics)**: Collapsible analytics card within the Compare Classes screen aggregating observation chips across selected classes, featuring per-class breakdown badges and top 5 by section tables.
  - **Comprehensive Class Exports**: Integrated automatically into Whole Class Reports (Full Year, Semester 1, Semester 2, and Test Reports) under an "Observations & Feedback Summary" section with both Overall Top 10 and Best 5 by Section breakdown tables, appended to Excel (`.xlsx`) exports as dedicated analytical summary blocks with per-class breakdowns, and embedded within standalone HTML exports (`.html`).
- **Drag & Drop Test Reordering, Duplication & Context Menu Actions**: In the **All Tests** panel:
  - **Past-Taken Test Reminder & Motivator System**: Whenever a test has already been taken (`testDate <= today`) and there are remaining unscored students, the test chip automatically highlights in warm terracotta (`test-taken-pending`) or urgent rose red (`test-taken-overdue` if past the correction deadline). Compact Neobrutalist pills display the remaining student count, estimated correction time (ETA, calculated from class average or defaulting to 15m/student fallback), and deadline status (`Due {date}`, `Due today`, or `Overdue ({date})`). Hovering shows a comprehensive tooltip with date, remaining count, time estimate, deadline, and cheerful tips from Scoring Motivators.
  - **Right-Click Test Item Menu & Safe Deletion**: Right-click any test chip (`all-test-item`) in the overview or test column header in summary view to open a contextual popup menu offering quick actions: **Open test**, **Edit name / Rename**, **Edit test settings / Options**, **Mark as marking completed / in progress** (instantly suppressing pending/overdue remaining student highlight pills and countdowns), **Duplicate / Copy test**, **Test Links & Attachments**, **Reveal in folder** (opens native system folder and preselects the test evaluation `.js` file), **Test Report (Whole Class)**, **Individual Test Reports**, **Export Test Report (HTML & Word DOCX)**, and **Delete Test**. Selecting **Delete Test** asks for confirmation, safely shifts remaining tests to the left, deletes the trailing test evaluation file from disk, instantly updates the UI, and automatically unlinks and shifts linked Planner entries (`gsLink` and `_gradeRef`) so deleted tests are never resurrected.
  - **Filesystem-Driven Test Counts**: Grade Sheet automatically counts tests based on the actual test evaluation files found on disk (`sem1-test-*.js` / `sem2-test-*.js`). Deleting a test file directly in Windows Explorer or system file manager cleanly removes it from the test roster without leaving phantom or ghost slots.
  - **Intelligent Dirty-Checked Disk Saving**: Grade Sheet serializes and compares snapshot data hashes before executing disk writes. Opening the application or navigating views performs zero unnecessary file writes, ensuring files on disk and their modified timestamps are updated only when actual grading or configuration changes occur.
  - **Drag to Reorder**: Drag to the left/right edges of a chip in the same class to freely reorder tests (T1, T2, etc.).
  - **Drag onto another test**: Drag directly onto another test (center of same class test or onto a test in another class) to open the Duplicate Test modal pre-filled with source and destination tests and choose which elements (name, date, grading criteria, scale, weighting) to duplicate.
  - **Drag onto empty slot**: Drag onto an empty `+ New Test` slot (or empty row area) of any class to instantly create a new test copying the full test configuration.
- **Custom Display Names**: Displays student names according to the configured format or nicknames.
- **Reference Data Editor, Multipliers & Custom Observation Sections**: Customize evaluation criteria descriptors (`user/correction-criteria.js`) and grading scale thresholds (`user/grade-scale-models.js`). The **Test Options** modal features a dedicated **Observation Chips** tab in its top tab bar (`General Info`, `Weighting`, `Grading Scale`, `Criteria`, `Observation Chips`) to select and preview the active observation chip bank (grouped by section), quick-add new chips with section assignment (`+ Add Chip`), and configure default observation section presets for the test with 1-click **Sync with Bank**. Users can reorder both default observation sections and chip bank sections/categories directly in the modal via drag-and-drop handles (`order.svg`) and Up / Down arrow buttons. Reordered default observation sections automatically synchronize across new and existing student evaluation records upon saving. Observation chip selections persist per test/class across sessions and test duplications. In the student evaluation modal, observation sections dynamically render each section's assigned chips with color-coded accent borders, custom section colors, live drag-and-drop reordering, interactive multipliers, and full Markdown feedback notes. Clicking any category tag badge (`note-checklist-section-tag`) directly in an observation section opens an instant popup note that defines a new chip, saves it to the chip bank, and immediately adds it as selected to the student's evaluation record.
- **Settings Menu, Summary Display & Default Grade Colors**:
  - Accessible via the **Settings** button on the Classes overview topbar, the **Settings** button on the Class Summary screen toolbar, and inside the **Manage Class ▾** dropdown menu (`Summary Settings & Colors…`).
  - **Summary Display & Colors**: Supports global vs. per-class scope, compact rows, zebra striping, cell vs. badge style, table zoom (`Small`/`Normal`/`Large`), sticky header and sticky student name column, passing threshold & borderline margin highlighting, average decimal precision & rounding (`Exact`, `0.1`, `0.25`, `0.5`), missing grade policy (`Exclude`, `0`, `Min grade`) and empty cell text (`—`, `Abs`, `N/A`), column visibility toggles (statistics footer, Rank, Comments), coloring scope (`All`, `Averages only`, `Off`), palette style (`Standard`, `Muted`, `High Contrast`, `Colorblind-Safe`), and a dynamic scale-step generator (`min`–`max` by `step`).
  - **Grading & Export Defaults** (`js/grade-sheet/gs-settings-extended.js`): Configure default new-test weight, grading mode, rounding, scale bank/model, criteria bank, Term 1 / Term 2 weighting, bonus grade capping, default name format (including `Anonymous ID`), report header metadata (Teacher, School, Subject), delete confirmation toggle, and 1-click **Export / Import Settings JSON** profile backup.
  - **Unified Manage Database Integration**: The **Correction Criteria**, **Grading Scale Models**, and **Personalised Chips** tabs in Grade Sheet Settings display read-only bank previews and launch **Manage Database** (`manage-database.html?type=...&file=...&embed=1`) in an embedded modal (or full window) with real-time `BroadcastChannel` (`cmt-criteria`, `cmt-scales`, `cmt-chips`) bank synchronization.
  - **Summary Display & Colors Tab**: Features a dedicated configuration tab in the unified Settings & Reference Data modal.
  - **Global vs Per-Class Scope**: Set default options applied globally across all classes, or toggle class-specific overrides when configuring a specific class.
  - **Table Visual Options**: Toggle **Compact table rows** (reduced padding for high-density viewing), **Zebra striping** (alternating row backgrounds), and **Grade Cell Style** (switch between classic *Full cell background* and modern *Colored badge / pill*).
  - **Grade-by-Grade Color Picker & Anchor Gradient Interpolation**: Customize individual grade mark colors (1.0 to 6.0 in 0.5 steps) using tactile color swatch buttons that open an interactive popover picker (50 curated color tiles, native color picker, and hex inputs). Select two or more **Anchor** grades (e.g., 6.0, 4.0, 1.0) and click **Interpolate Gradient** to auto-calculate smooth, mathematically blended RGB transitions across intermediate grades while preserving manual fine-tuning.
  - **Curated Palette Presets, Copy from Scale & Live Preview**: 1-click presets including *Classic (Green-Red)*, *Pastel (Neobrutalist)*, *Blue & Amber (High-contrast accessible)*, *Cool Emerald*, and *Reset Defaults*. Teachers can also select **Copy from scale** to instantly import and harmonize grade colors directly from any defined grading scale model in the system (with automated gradient interpolation for any intermediate half-steps), backed by an instant **Live Preview** strip.
  - Changes persist safely to `user/summary-display-settings.js` in Electron mode (with `localStorage` fallback) and broadcast in real-time across open windows.
- **Seamless External Grade Integration (Oral Marking & Participation Tracker)**: One-click export and synchronization pipeline connecting live oral exam sessions and participation trackers into Grade Sheet:
  - **Scale Preservation**: Explicit grades and objective scoring criteria from Participation Tracker or Oral Marking import without distortion or unintended recalculation against default percentage rubrics.
  - **Dynamic Slot Allocation & Deep Linking**: Automatically targets the next available test slot or creates a new test, navigating directly into the imported test sheet.
  - **Instant Cross-Window Synchronization**: Live updates broadcast across windows via `BroadcastChannel` (`cmt-grades`, `cmt-gradesheet-nav`) and storage listeners so running Grade Sheet sessions refresh immediately without manual reloads.
- **Comprehensive Analytics, Granular Report Elements Customization & Inline Feedback**: Generate whole-class year/semester/test reports or individual student reports with interactive SVG charts (grade distributions, test progression timelines, quartile boxes, and performance matrix). The **Individual Student Report** selector allows selecting either an individual student or **Whole Class (All Students)** to batch-generate and export test, semester, or annual reports for every student in one cohesive document. In the Report Preview viewer, teachers have complete control over included sections via the **Elements & Options** modal (`#gs-report-btn-options`), allowing toggling:
  - **Include Competences**: Curriculum standards performance and coverage tables.
  - **Include Exercise Means**: Exercise/criteria class mean benchmarks column.
  - **Include KPI Summary Cards**: High-level metrics (Final Grade, Points Scored, Class Benchmark, Quartiles).
  - **Include Charts & Visualizations**: Benchmark gauges, difficulty progression timelines, and distribution histograms.
  - **Include Criteria Breakdown**: Exercise point totals and weightings.
  - **Include Criteria Comments**: Individual qualitative criterion notes.
  - **Include Observations & Feedback**: Qualitative feedback where tags/chips and teacher markdown notes flow seamlessly inline without intrusive box borders or line breaks.
  - **Include Observation Chips Stats**: Dedicated frequency analytics section detailing top 10 observation chips and section breakdowns in class reports.
  - **Include Grading Scale**: Full grade threshold scale conversion table.
  - **Fit to 1 page**: Auto-scaling script dynamically fitting each student report cleanly onto a single sheet.
  - **Individual Report Templates & Clear Class Comparison**: Individual and batch student reports (Test, Semester, Annual) support 4 built-in layout templates—**Student-Friendly** (default, with side-by-side *Your Grade vs. Class Average*, plain-language benchmark summary, and a labeled 1–6 gauge with `4.0` pass marker), **Classic / Detailed**, **Compact Slip**, and **Narrative / Parent-Ready**—plus a **Custom Template Manager** (`#gs-custom-template-modal-overlay`) supporting `{{token}}` placeholders and custom CSS. Custom templates save to `user/custom-data/report-templates/custom-report-templates.js` and are also accessible in **Manage Database → Report Templates**.
  All selected report element toggle preferences automatically persist to <code>user/report-options.js</code> and synchronize across teacher workstations and active windows.
- **Compare Classes Module (Cross-Class Performance & Below-Passing Analytics)**:
  - Accessible directly via the **Compare Classes** navigation tab (`#gs-tab-compare`) and the Overview toolbar button (`#btn-compare-classes`).
  - **Multi-Class Scope Filtering**: Compare any combination of classes using interactive multi-select pills, with quick filters by academic year and grade level, plus *Select All* and *Clear* actions.
  - **Comprehensive Multi-Term Analysis**:
    - **Full Year View**: Annual class averages, medians, dispersion ($\sigma$, range), distinction rate ($\ge 5.5$), and S1 → S2 progression delta ($\Delta$).
    - **Semester 1 & Semester 2 Views**: Dedicated term-by-term comparative breakdowns.
    - **Individual Tests View**: Cross-class test comparisons aligned by test order (T1, T2...) or matching test name, with per-test difficulty ratings and failure percentages.
    - **Distributions View**: Full grade distribution histograms across achievement tiers.
  - **Key Benchmark & Risk Metrics**: Real-time side-by-side KPI cards and matrix table highlighting **Below Passing Grade** (< 4.0) headcount and percentage in high-visibility warning badges, Passing Rate ($\ge 4.0$), Distinction Rate ($\ge 5.5$), and deviations from the pooled Cohort Benchmark ($\pm \Delta$).
  - **Neobrutalist Visual Charts**: Stacked Pass vs Below Passing horizontal SVG bar charts, class mean progression trajectory line charts, distribution histograms, and quartile box plots.
  - **Top 10 Most Frequent Observation Chips (Cohort Comparison)**: Collapsible Neobrutalist summary card positioned directly beneath the KPI cards and above the comparative matrix table. Aggregates the 10 most frequent observation chips across all selected classes for the active scope (Full Year, Semester 1, Semester 2, or Test), showing rank badges, category tags, occurrence counts, distinct student headcounts, cohort percentages, and per-class breakdown pills.
  - **Multi-Format Export & Tour**: Export comparative reports to printable PDF via the Report Preview modal, multi-sheet Excel workbooks (`.xlsx`) with overview matrix, student scores, and dedicated Top 10 Observation Chips blocks, standalone HTML, **Copy as Picture (WebP)** to the clipboard, and a guided interactive tour (`showGsCompareTour`).
- **Correction Criteria Reference**: View evaluation rubrics with grade descriptors and point values in a dedicated window with an **Export** button offering direct saving to the `to-print` folder or custom file picker selection, or export directly to PDF, Markdown, or HTML. Personalised test-only criteria automatically render point-based rows (e.g., 0, 1, 2, 3 for a 3-point exercise).
- **Multi-Format Localized Exports & General Config Integration**: Export grade reports to Excel (`.xlsx`), CSV, Word (`.docx`), standalone HTML with resizable/draggable columns, vector PDF / Print sheets respecting global page size, orientation, and margin settings from [General Config](#general-confightml), or **Copy as Picture (WebP)** directly to the clipboard from the Report Preview modal and Summary, Test, and Compare export menus. Full multilingual i18n support across English, French, German, and Italian with universal export completion dialogs offering **Open File**, **Open Folder**, and **Open with Document Editor** (for HTML).

---

### competence-portfolio.html

Centralized curriculum tracking and auditing dashboard aggregating learning standards across Planner, Lesson Creator, Board, and Grade Sheet.

#### Features
- **Coverage KPIs**: Real-time summary cards displaying Total Competences, Covered to Date (with percentage progress bar), Assessed (in Grade Sheet), Delivered (in Lesson Creator/Board sessions), Planned (in Planner), and Untouched remaining standards.
- **Criteria-to-Competence Auto-Resolution**: When scanning Grade Sheet evaluations, the portfolio engine queries `LinksService` for linked criteria (`cmt:criterion:...` ↔ `cmt:competence:...`) and automatically attributes student assessment scores to the linked standards, calculating live class achievement averages and student mastery percentages across all criteria-based tests.
- **Domain & Strand View**: Collapsible accordion grouped by curricular strands (Reading, Writing, Speaking, Listening, Grammar, Literature). Each strand displays a progress meter and detailed competence cards with status tags (`Planned`, `Delivered`, `Assessed`, `Untouched`), Level badge, Sub-Domain label, and Tags chips.
- **Detailed Description Support**: Global toolbar toggle and per-card interactive expanders displaying bulleted detailed description lines across Domain View and Matrix Table. Includes full detailed description breakdown in the Activity & Assessment Modal, searchable content matching, dedicated CSV export column, and print-ready formatting.
- **Audit Timeline**: Chronological event feed tracing every planned lesson, classroom activity, and evaluation date linked to specific curriculum codes.
- **Matrix Table & Multi-Field Filtering Toolbar**: Complete schema filtering with dedicated dropdowns for **Subject**, **Year Level**, **Level / CEFR / Cycle**, **Source**, **Domain**, dynamic cascading **Sub-Domain**, **Tags**, and **Status** (`All`, `Covered`, `Assessed`, `Delivered`, `Planned`, `Untouched`), plus live cross-field search and 1-click **Reset Filters**.
- **Dense Tabular Columns**: High-density matrix displaying Code, Statement, Domain, Sub-Domain, Year Level, Level, Subject, Source, Tags, Planned count, Delivered count, Assessed count, Class Mean Score (average %), and Status.
- **Blazing Fast In-Place Node Reconciliation & Pre-Indexed Search**: Adopts Dictionary's zero-teardown DOM recycling (`syncNodes`) across Accordion, Table, and Timeline views, retaining collapsed/expanded domain state without `innerHTML = ''` container wipes. Search utilizes normalized diacritic-insensitive `fold()` hashing precomputed on load, debounced keystroke evaluation (60ms), O(1) multi-filter Set lookups, and CSS `content-visibility: auto` GPU acceleration for instant response times.
- **Activity & Assessment History Modal**: Detailed modal inspector showing complete pedagogical descriptions, structured metadata chips (Domain, Sub-Domain, Level, Year, Subject, Source, Tags), linked cross-database competences, and touchpoint provenance with direct jump links to Grade Sheet, Lesson Creator, Board, and Planner.
- **Reports & Exporting**: One-click CSV export (`Competence_Portfolio_[ClassName].csv`) with all 18 schema & tracking columns (including Detailed Description), and printer-ready PDF/paper audit reports.

---

### participation-tracker.html

Comprehensive analytics dashboard sourcing session data from [Class Management](#class-managementhtml).

#### Features
- **Visual Analytics**: Interactive participation trend line charts, total pick counts, positive/negative point distributions, gems, thumbs up/down, and strikes.
- **AI Participation Report & Instant Summary (`js/participation-tracker/pt-ai-report.js`)**: Click **AI Report** in the toolbar to generate a concise, analytical bullet-point report (supporting both **Group Overview** aggregate-only analysis and **Selected Student** scope) diagnosing engagement skew, chronological momentum, pick equity, attendance/exam session impact, badge patterns, and actionable teaching recommendations. Streams live from the built-in offline `SlmService` (with an **AI** status marker in `#app-nav` opening AI Studio) or falls back to an instant deterministic analytical template when no model is loaded, with **Edit Markdown** and exports to **Markdown (`.md`)** (with **Open with Document Editor**), **Semantic HTML (`.html`)**, and **PDF (`.pdf`)**.
- **Overhauled Comparative Group Summaries (`js/participation-tracker/pt-compare.js`)**: Dedicated **Compare Groups** modal (`More → Compare groups`) with KPI highlight cards (Top Engagement, Highest Attendance, Most Active Calling, Highest Avg Grade), an interactive HiDPI horizontal bar chart with metric switchers (`Net/s/st`, `Pos vs Neg`, `Pick/s`, `Attendance %`, `Avg Grade`) and 60fps hover tooltips, a sortable comparison table with inline progress bars and sticky group column, click-to-switch class navigation, and metadata-enriched class selection.
- **Dynamic Window Positioning & Safe Bounds**: Multi-monitor and safe-bound window positioning.
- **Full Localization (i18n)**: Fully translated UI across English, French, German, and Italian.
- **Session & Student Overviews**: Detailed tabular logs per session and per student.
- **Collision Auto-Healing**: Automatically de-collides session timestamps and student IDs on load and disk persistence, ensuring overlapping saves from multiple classes or devices are never dropped, overwritten, or cross-contaminated.
- **Provisional Grading Engine, Live Grade Sheet Link & Multi-Class Phase Rollover**: Custom rule configurator (`js/shared/participation-grading.js`) converting participation points into grades, with one-time **Export to Grade Sheet** (including an option to import as a frozen final grade) and persistent **Link & Auto-Update in Grade Sheet**. Once linked (from Participation Tracker or directly inside Grade Sheet's *Test Actions*), any number of participation test slots per class/term automatically recalculate and overwrite scores and rule criteria points whenever Class Management saves sessions or Participation Tracker updates rules, with selectable date scopes (*Current Term/Semester*, *Custom Date Range*, or *All Recorded Sessions*). The **Finish Phase / New Term** modal (`js/participation-tracker/pt-phase-rollover.js`) provides per-class toggle switches (one, several, or all classes) to sync & freeze linked Grade Sheet tests directly and archive (`groupParticipation/archived/<class>/`) & clear active sessions for a fresh tracking phase.
- **Multi-Track Session Interaction Timeline & Flow Visualization**: High-DPI HTML5 Canvas multi-track interactive timeline graph accessible via the **Timeline** button on any Session History row or clicking the row directly:
  - *Track 1 (Intervals & Modes)*: Color-coded Neobrutalist duration blocks for timers, active working modes, and team work sessions with elapsed duration readouts.
  - *Track 2 (Cumulative Pacing)*: Step/area cumulative engagement curve illustrating classroom pedagogical momentum and call-and-response rhythm throughout the lesson.
  - *Track 3 (Event Stems & Scatter Nodes)*: Tactile stemmed scatter nodes with embedded SVG icons from `assets/icons/` (`plus.svg`, `close.svg`, `dice.svg`, `clock.svg`, `groups.svg`, `award.svg`, `comments.svg`, `user-check.svg`, `test-creator.svg`) and student name labels.
  - *Comprehensive Badge & Mark Differentiation*: Renders built-in badges (`+` positive mark in mint green `#2e7d32`, `−` negative mark in crimson red `#c62828`) as well as custom badges (pedagogical codes like `RV` Renvoi, `DNF`, `OM`, `AT`, `1️⃣`–`6️⃣`, and emojis 💎, 👍, 👏, ⭐, etc.). Built-in pluses and minuses are accessible under both *Points* and *Badges* category filters.
  - *Team Badge Mapping & Event Synthesis*: Badges awarded to groups or teams automatically map to all member students on individual timeline views. Sessions lacking granular interaction logs automatically synthesize chronological badge events from student profile records so no badge award is lost.
  - *Click-to-Focus Student Timeline*: Clicking any student scatter node directly on the canvas or clicking the **Timeline** button in a student's detail modal immediately launches the timeline isolated to that student.
  - *Customizable Time Scaling & Planner Timeslot Alignment*: Toggle between Elapsed time (`+00:00`, `+05:00`) and Clock time (`09:00`, `09:05`), with official **Planner Slot** bounds (e.g. `08:30 – 09:25`) automatically or explicitly limiting the X-axis to the exact scheduled lesson period, alongside duration presets (**Auto-fit**, **45m**, **50m**, **55m**, **60m**, **90m**, or custom minutes).
  - *Explicit Planner Slot Connection*: Sessions explicitly connect to scheduled weekly timetable slots (from `planner-config.js`) or planned lesson entries with a toolbar slot selector. Connected planner slots display as clickable Neobrutalist pills in the Session History table (`08:30–09:25`), with any out-of-bounds interactions neatly clamped and highlighted.
  - *Granular Category Chips & Student Isolation*: Toggle event categories (*Points*, *Picks*, *Timers*, *Teams*, *Badges*, *Attendance*) and isolate individual student participation curves via the student dropdown filter.
  - *Live Scrubbing & Neobrutalist Hover Tooltip*: 60fps rAF-throttled hover scrubber showing exact time offsets, student names, action details, and timer intervals.
  - *Classroom Health KPI Bar*: Summary metrics displaying total interactions, pacing rate (actions/min), active timer duration, team time %, and count of uncalled/unengaged students.
  - *Full-Screen Modal & Vector SVG / PNG Export*: Expand into a full-screen view or export publication-quality vector SVG diagrams and high-res PNG images with universal **Open File** and **Open Folder** completion dialogs.
- **Exam Session Tracking, Participation Isolation & Retroactive Designation**: Sessions marked as exam sessions in Class Management display an **EXAM** pill badge in the Session History table and individual student timelines. Exam sessions are automatically and completely excluded from participation statistics, provisional grading calculations, and attendance rate denominators to prevent test days from diluting or distorting student evaluation. Teachers can also retroactively mark any past session as an exam (or remove exam status) at any time directly in Participation Tracker via the History table action button, clicking the **EXAM** badge pill, or the Class Overview header toolbar button.
- **Manual Session Creation & Cross-Tool Session Tagging (`js/shared/session-tags.js`, `js/participation-tracker/pt-session-manager.js`, `js/participation-tracker/pt-tag-rules.js`)**:
  - Tag sessions with preset chips (**Exam**, **Quiz**, **Lab**, **Review**, **Oral**, **Project**) or custom tags directly in **Planner** (`entry.tags`, propagated to Class Management & Board), **Class Management** (saved to `CMS_DB_EXPORT` even with 0 student interactions), **Board** (`_sessionTags`), and **Participation Tracker** (via **Add Session** or **Tags** on any history row).
  - Configure **Per-Tag Special Rules** inside Participation Tracker's tabbed **Objectives & Grading Rules** modal (**Grading Rules** | **Session Tag Rules** | **Provisional Grades**) to set positive/negative point multipliers (`×`) and participation inclusion overrides per tag (first matching rule applies; raw `Pluses (+)` / `Minuses (-)` counts are preserved while **Net**, **Charts**, and **Provisional Grades** reflect the multipliers).
- **Overhauled Class & Student Analytics Graphs, Grade Evolution & Exam Impact**:
  - *Interactive HiDPI Class & Student Charts (`js/participation-tracker/pt-analytics-charts.js`)*: Both the Class Trend graph and Individual Student Performance graph feature 60fps hover crosshairs with rich Light Neobrutalist tooltips, mode switchers (**Activity**, **Net / Student**, and **Avg Grade** for classes; **Points & Picks**, **Cumulative Net**, **Net & Rolling Avg**, and **Participation Grade** for students), and class-average dashed reference lines on student charts.
  - *Exam Session Markers & Multi-Exam Before/After Impact Analysis*: Exam sessions appear as distinct shaded vertical markers (`EXAM`) on both class and student timelines without diluting participation curves, paired with a multi-exam **Exam Impact** bar and **Exam Influence** profile card supporting selectable per-exam windows (`E1`, `E2`, ...), baseline-to-latest progression, and a per-exam breakdown table comparing Net/session, Positive/session, Picks/session, and Participation Grade.
  - *Overhauled Student Stats Profile Modal*: Clicking any student opens a dedicated **Student Profile** modal displaying a structured Light Neobrutalist profile header (group, class rank, attendance rate, trend), 5-card KPI grid with positive/negative ratio bar, a **Provisional Grade & Objectives Breakdown** meter with per-rule progress bars, an **Exam Influence** card, trend chart, and session log, plus **Prev / Next** student stepping (`Alt+Left` / `Alt+Right`) and direct **Edit Interactions**.
- **Compact Toolbar, Sticky Quick-Jump Bar & Modal-First Controls (`js/participation-tracker/pt-student-nav.js`)**:
  - *Compact Controls & Modals*: Keeps the top bar focused on class group pills, a **Date Range** filter modal button, **Objectives & Grading**, **Export**, and a **More** menu (**Compare groups**, **Import & Merge** modal, **Print**, **Finish Phase / New Term**, and **Display & Data Settings** modal containing Name Display, Show Archived, and Reset Group).
  - *Sticky Quick-Jump Bar*: Keeps workspace view tabs (**All**, **Class Overview**, **Sessions & Chart**), a current-class student dropdown, and the global cross-group search (`Ctrl+K` or `/`) pinned at the top while scrolling.
  - *Class Overview Filter & Sticky Student Column*: Inline quick-filter input filters class rows in-place (`smooth-dom-sync`), while the **Student** column stays pinned horizontally and **Session History** caps its scroll height so student records are always reachable.
  - *Keyboard Shortcuts*: `Ctrl+K` / `/` focuses global student search; `Alt+Left` / `Alt+Right` steps through students in the active class.
- **Multi-Format Analytics Exports**: Export exhaustive reports (HTML) and category breakdowns (XLSX, DOCX) with universal completion popups for immediate opening and editing.

---

### administrative-groups.html

Comprehensive student administrative tracker, medical & SEN accommodation manager, and behavioral infraction scoring system.

#### Features
- **Master Administrative Spreadsheet**: Centralized student database tracking contact info, parent emails/phones, medical notices (PAI), exit authorizations, and special educational accommodations (PAP, PPRE, PPS, tiers-temps).
- **Sub-Tabs & Filtering**: Dedicated views (*Master Roster*, *Demographics*, *Emergency & Medical*, *Accommodations & SEN*, *Discipline & Sanctions*, plus custom tabs). Filter by class group or active term/period, with live student search.
- **Infraction Tracking & Point Weighting**: Configurable infraction categories (forgotten equipment, tardiness, classroom disruptions, incomplete homework, attitude, etc.) with custom point weights and icons.
- **Automated Sanction Rules Engine**: Evaluates accumulated student points against customizable threshold tiers to display recommended disciplinary actions (1-on-1 talks, parent notifications, reflection homework, detentions, official contracts, CPE referrals).
- **Flexible Period Scope & Chips**: Configure sanction rules to trigger cumulatively across the whole year, per period individually, or on specific selected terms via interactive Period Chips.
- **Student Profile & Action Timeline**: Full modal profile per student displaying complete intervention history. Log new follow-up meetings and actions with type, title, date, notes, and student commitments.
- **Direct Import & Wizard**: Import `.pdf`, `.xlsx`, `.xls`, `.csv`, or `.json` files with automatic column detection, period selection, and choice of merge mode (*Add / Accumulate* vs *Overwrite*).
- **Multi-Category Export & Print**: Export specialized reports (*Master Roster*, *Emergency & Medical*, *Exam Accommodations Proctors Sheet*, *Discipline & Sanctions*) to **HTML** (editable), **XLSX** (Excel), **PDF** (vector print layout), **DOCX** (Word), or **CSV**, featuring themeable CSS export styles with isolated iframe preview (Light Neobrutalist, Modern Clean, Classic Academic, Plain Mono, Dyslexic / High-Legibility) and direct vector PDF generation.
- **Student & Period PDF Attachments (Universal Links Graph)**:
  - *Student PDF Attachments*: Attach PDF documents (medical PAI protocols, SEN/PAP accommodation forms, parental contracts, disciplinary letters) directly to any student from their profile modal. The document is safely stored in `user/attachments/admin-groups/students/<studentUuid>/`, registered as a `cmt:file:...` entity, and linked to `cmt:student:<uuid>` in `LinksService`. Displays a paperclip count badge on the student name with 1-click **Open PDF**, **Links & Tags**, and **Unlink** actions.
  - *Period PDF Attachments*: Attach administrative period guidelines, council minutes, term exam timetables, or attendance summaries to specific terms/periods. Stored in `user/attachments/admin-groups/periods/<periodId>/` and linked to `cmt:period:<periodId>`. Accessible via the interactive Period Filter Chips (`[ P1: Trimestre 1 📎 1 ]`), the dedicated **Period PDFs / Attach ▾** modal, or **Rules & Discipline Settings (Tab 4: Periods & Terms)**.
  - *Bidirectional Links & Tags Integration*: 1-click access to the universal **Links & Tags** modal (`TagLinkModal`) for students and periods, connecting administrative records to lesson plans, tests, grade sheets, and curriculum competences across the entire application suite.
- **Rules & Discipline Settings (⚙)**: Customize navigation tabs, add/remove spreadsheet columns, adjust point weights, configure sanction tiers, and generate trimester/semester/custom period date ranges.
- **Archiving & Safety Erasure**: Archive students while preserving historical disciplinary logs, erase administrative data only, or execute synchronized deletion across all master rosters.

---

---

### lesson-creator.html

Neobrutalist instructional design studio for constructing structured, competency-aligned lesson plans with modular phases, curriculum descriptor coverage audits, and direct execution in Class Management.

#### Features
- **Interactive Phase Timeline**: Construct lessons block by block with drag-and-drop reordering, phase splitting (subdividing into independent timed segments), cloning, and deletion.
- **Pedagogical Template Models**: 1-click generation of standard frameworks:
  - **3-Part Lesson**: Starter / Diagnostic, Main Learning Activity, Plenary / Synthesis.
  - **5E Instructional Model**: Engage, Explore, Explain, Elaborate, Evaluate.
  - **PPP Language Framework**: Presentation, Practice, Production.
- **Compact Outline View Mode & Dual-View Switcher**: Segmented toggle in the timeline header to switch between **Detailed View** (full editable fields for objectives, resources, teacher/student actions, and descriptor tags) and **Compact Outline View** (sleek 40px single-line bars displaying phase index, cumulative start/end pacing clock, inline title, activity and interaction mode badges, duration, and 1-click `▲` / `▼` precision reordering arrows). In Compact mode, teachers can expand individual cards in-place with `▼ More` / `▲ Less` to edit full text without leaving outline view.
- **Custom Phase Fields with Markdown & HTML Formatting**: Add bespoke pedagogical fields to any phase (e.g. *Differentiation*, *SEN Accommodations*, *Homework / Assignments*, *Tech Setup*, *Assessment Criteria*). Teachers can customize the field title freely, choose the rendering format (**MD** for GitHub-flavored Markdown, **HTML** for formatted web elements, or **TXT** for plain text), and toggle smoothly in-place between **Edit** and live **Preview** rendered via `marked`. Includes 1-click **Duplicate to All Phases** per card, batch field creation across the whole lesson via *Edit → Add Custom Field to All Phases…*, and granular export toggle options in HTML, Print/PDF, Excel, CSV, and Copy as Text workflows.
- **Phase Activities & Interaction Modes with Beginner Explanations**: Every lesson phase features color-coded activity pills (*Warm-up / Bell Ringer*, *Direct Instruction*, *Guided Practice*, *Independent Practice*, *Group Task*, *Discussion*, *Formative Check / Quiz*, *Plenary / Exit Ticket*) and interaction mode pills (*Whole Class*, *Teacher-Led*, *Solo*, *Pairs*, *Small Groups*, *Stations*). Hovering over any pill immediately displays a beginner-friendly explanation and pedagogical guidance in a multi-line tooltip. Clicking the tactile **?** button next to the Activity or Mode headers (or via *View → Phase Activities & Modes Guide…*) opens a dedicated **Phase Activities & Modes Guide** modal detailing purpose, pedagogical rationale, and ideal classroom timing across all 4 languages (English, French, German, Italian).
- **Dedicated Lesson Outline & Reorder Modal**: Accessible via the header `Reorder…` button or *Edit / View* menus, this full-overview dialog provides a color-coded pedagogical pacing bar, cumulative timestamps (`00:00 – 00:10`), drag-and-drop reordering, 1-click placement buttons (Move to Top ⤒, Up ▲, Down ▼, Bottom ⤓), inline title/duration inputs, `Auto-Balance Durations` (scales phase durations proportionally to match target lesson time), and `Reverse Order`.
- **Dynamic Time Budget & Cumulative Pacing**: Real-time calculation of cumulative start/end timeline ranges (`00:00 – 10:00`, `10:00 – 30:00`) on every card and total planned minutes against target class duration with visual color-coded status badges.
- **Descriptor Bank & Multi-Source Subject Integration**: Slide-out drawer (`Ctrl+B`) for browsing curriculum standards across Subject, Year Level (Y7–Y13), Semester, Category, and Subcategory. Subjects are aggregated dynamically across Group Editor (including classes), Competences, Correction Criteria, and Custom DB, automatically synchronizing when selecting a class, with on-the-fly custom subject entry. Attaching descriptors to specific phases via `+ Tag` or drag-and-drop automatically registers entities and establishes bidirectional links in `LinksService` (`cmt:competence:<compCode>`), updating link counts in real time.
- **Activity Bank View Customization & Presets (`Ctrl+Shift+B`)**: Slide-out drawer for pre-built pedagogical activities with customizable view presets (*Detailed / Full*, *Compact / Summary*, and *Minimal / Mini*), in-place card expansion (`Details ▾` / `Details ▲`), an *Expand All / Collapse All* batch toggle, and a granular *Customise View* modal controlling visibility of individual fields (Title, Duration, Activity Type Pill, Interaction Mode Pill, Category Badge, Prompts & Descriptions, Tags, and Add Button) with persistent local settings. Adding an activity to a lesson via `+ Add to Lesson` or drag-and-drop automatically registers the activity and creates bidirectional links (`cmt:activity:<id>`), including links for any pre-assigned competence descriptors.
- **Floating Lesson Companion Window (`pages/lesson-companion.html`)**: Detachable, always-on-top compact desktop widget displaying cumulative lesson timings (`00:00 – 15:00`), active phase countdown timer with stopwatch controls, overtime alerts, previous/next phase steppers, and real-time live synchronization with Lesson Creator via `BroadcastChannel` and `localStorage`.
- **Unit Sequences & Curriculum Progression**: Group multiple lesson plans and assessments into a coherent named unit sequence (e.g. *Unit 3: Ecology & Biodiversity*). A prominent **Unit Sequence** status button on the main metadata panel gives 1-click access to the Sequence Manager dialog and displays active membership status (`Unit 3 (2/5)` or `None`). Manage sequence membership, filter by item type (*All*, *Lessons*, *Tests*), browse and open existing saved sequences directly from a selector in the Sequence Manager modal, jump instantly to any lesson or test with row-level **Open** buttons, add saved plans/tests, create new end-of-unit tests with 1 click (`+ Create Test for this Unit`), reorder items with Up/Down steppers, and auto-propagate updated sequence ordering and total counts to all sibling plan files and `user/lesson-sequences.json`. The persistent top **Sequence Bar** provides immediate *Prev / Next* navigation between linked items with automatic in-place plan saving and duplicate prevention before switching.
- **In-Place Update & Duplicate Prevention**: Loading an existing lesson plan by ID, filename, or linked timetable slot safely preserves its persistent UUID and internal file paths. Saving updates the existing record in-place, cleans up previous filenames upon title or date renaming, and avoids duplicate file proliferation.
- **Entire Unit Sequence Export**: Export whole teaching units with all lessons and tests in one operation via the Sequence Manager or top Export menu (**Export Entire Unit Sequence…**) in both **Lesson Creator** and **Test Creator**. Supports **9 export formats**: **HTML Booklet** (interactive multi-page document with Table of Contents, full lesson plans, and printable tests), printable **PDF**, editable **Word Document (.doc)**, **LibreOffice Writer (.odt)**, multi-sheet **Excel Workbook (.xlsx)** and **OpenDocument Spreadsheet (.ods)** (with dedicated tabs for *Unit Overview*, *Lessons & Phases*, *Assessments & Tests*, and *Competences Coverage*), universal tabular **CSV**, combined **Markdown (.md)** for Document Editor, and portable **JSON Archive bundle**. Offers the **full homogenized suite of individual Lesson and Test export options**:
  - **1. Unit Overview & Table of Contents**: Configurable TOC columns (`#`, Item Type, Session Title, Duration, Objectives, Competences, Target Vocabulary, Homework) and 5 competence display layouts (Dedicated Column, Under Title Sub-row, Summary Matrix, Column + Matrix, or None).
  - **2. Lesson Plans (Layout, Presets & Columns)**: Choose between **Standard Phase Cards** or **Horizontal Landscape Table** layout (with interactively resizable columns, natural word-boundary wrapping to prevent mid-word line breaking, and simple shadow-free competence badges), apply 1-click quick presets (*Full Plan*, *Teacher Guide*, *Student Handout*, *Summary Outline*), and toggle 6 metadata sections plus 12 individual phase card / table columns (Timing, Activity Type, Interaction Mode, Phase Objective, Description, Teacher Actions, Student Actions, Differentiation/SEN, Formative Check, Materials, Homework, Phase Competences).
  - **3. Attached Tests (Render Mode, Variants, Header, Scale & Rubrics)**: Render tests as **Full Printable Exam Papers** (complete exercises, writing lines, and exam headers) or **Compact Summary Cards**, select Student Copy vs Teacher Answer Key, choose **Group A**, **Group B**, or **Both Variants A + B**, toggle numbered writing lines, toggle 9 exam header fields (Student Name, Class, Date, Teacher, Duration, Allowed Materials, Scope, Total Points, Instructions), select Grading Scale format (Full Table, Inline Strip, Grade Thresholds Only), and customize Competences and Assessment Criteria rubric display modes and individual table columns.
- **Coverage Matrix Audit (`Ctrl+M`)**: Comprehensive matrix displaying which curriculum standards have been taught across saved lesson plans, complete with progress meters and CSV export with instant Open File and Open Folder actions.
- **Live Lesson Runner HUD in Class Management (`Ctrl+R`)**: Run lessons interactively in [Class Management](#class-managementhtml) with automatic phase countdown timers, activity cues, and sound chimes on activity completion.
- **Universal Links & Tags Modal (`[LINKS: n | TAGS: m]`)**: Universal modal linking lesson plans to planner slots, class groups, tests, boards, competences, activities, vocabulary, and custom tags with live count badges and bidirectional synchronization. Features an interactive **Universal Tag Cloud** scanning all existing tags across the application suite with real-time filtering and 1-click quick tagging.
- **Planner Timetable Slot Linking**: Assign lesson plans directly to timetable slots in Weekly Lesson Planner using the interactive modal slot picker. Displays a `[SLOT: Date]` badge in Lesson Creator and a `[LESSON PLAN]` badge on timetable cards in Planner with right-click launch options.
- **Phase ↔ Board Mindmap Linking**: Link individual lesson phases to saved Board constellation mindmaps (`user/mindmaps/`) with optional focus node. Interactive phase cards render `[BOARD: Name]` badges, and Class Management's live lesson runner HUD automatically provides 1-click launch to project the linked board when the phase is active.
- **Word & Grammar Bank Drawer Tab & Automatic Linking**: Dedicated slide-out drawer tab to browse and filter vocabulary, definitions, and grammar gap-fill prompts by theme and CEFR level (A1–C2) across `wordDb.js` and `gapFillBank.js`. Inserting items into lesson phases via 1-click `+ Phase` or drag-and-drop automatically registers the lexical/grammar entity, establishes bidirectional links in `LinksService` (`cmt:wordbank:...`, `cmt:gapfill:...`), and updates the `[LINKS: n | TAGS: m]` badge dynamically.
- **Class Group Inheritance**: Selecting a class automatically inherits scheduled timetable period duration, subject, and year/CEFR levels.
- **Export to Board Mindmaps**: Non-destructively export or append lesson phase clusters as structured nodes directly into [Board](#boardhtml) constellation mindmaps.
- **Multi-Format Export with Granular Competence Field Selection**: Export formatted lesson plan documents to **HTML**, **DOCX**, **Markdown (.md)**, printable **PDF**, or curriculum coverage **CSV** and multi-sheet **Excel (.xlsx / .ods)**. A dedicated **Competence Details to Include** sub-panel lets you customize exactly which competence fields appear in exports (Competence Code, Title & Name, Base Description, Detailed Description Lines, Level/Tier Badge, Category Tags, Keywords/Tags, and Notes/Comments, with 1-click presets for *All Fields*, *Standard*, and *Code & Title*). Full support for the **Horizontal Landscape Table** layout with interactively resizable columns, natural word wrapping without mid-word breaking, and clean shadow-free competence chips. Destination selection allows saving directly to the `to-print` folder or using the native file picker, and universal completion dialogs provide one-click **Open File**, **Open Folder**, and **Open with Document Editor** (for HTML and Markdown files).
- **Per-Phase AI Fill & Context Menu** *(Developer & Beta Features)*: Click **AI Fill** on any lesson phase header—or right-click a phase card (`Fill Phase with AI…`, Duplicate, Split, Move, Delete)—to populate that phase in-place using the local AI generator (`js/pages/lesson-creator-ai.js`).

---

### test-creator.html

Neobrutalist test and exam authoring studio for creating printable assessments, quizzes, and formal exams with 11 exercise types, database linking, automated Group A / Group B variants, Seating Plan student assignments, correction criteria rubrics, and direct synchronization with Grade Sheet and Competence Portfolio.

#### Features
- **Comprehensive Assessment Header & Multi-Source Subject Integration**: Configure test metadata including title, class group, subject, teacher name, date, allocated duration (minutes), instructions, scope/curriculum benchmarks, and allowed materials with a live total points indicator. Subjects are dynamically aggregated across Group Editor (classes and defaults), Competences, Correction Criteria, and Custom DB with automatic class synchronization and custom subject entry.
- **11 Interactive Exercise Types with Multi-Item & Bulk Creation Support**:
  - Every exercise type supports adding, duplicating, editing, reordering, and deleting **multiple individual items/questions** inside a single exercise card, along with a universal **Bulk Add** dialog to quickly batch-generate multiple blank items or paste lines of raw text.
  - **Cloze (Fill in the blanks)**: Support for multiple gapped sentences/items. Mark blanks directly using `[brackets]` with optional Word Bank chips pool and per-blank point scoring.
  - **Multiple Choice Questions (MCQ)**: Multiple question items with configurable options and radio/checkbox selectors for correct answers. Includes bulk adding and option scrambling in Group B variants.
  - **Open Question**: Multiple short/long answer questions per exercise with per-question points, configurable per-item formats (ruled writing lines, dotted guide lines, blank boxed response areas, or squared math grids), customizable line allocations (`1–25 lines`), individual answer starters / prefixes (e.g. *Because...*), length guidance notes (*1-2 sentences*), and sample answers.
  - **Composition / Essay**: Multiple writing tasks or topic choices (e.g. Option A vs Option B) with line allocations, customizable essay writing lines (configurable line-height / spacing, line styles: `solid`, `dashed`, `dotted`, and thickness in px with clean margin layout without intrusive left borders), criteria rubrics, customizable rough work / draft areas (choice of blank box, ruled lines, dotted lines, or squared grid, space/lines allocation, placement before/after), and student proofreading checklists (full item builder with add/delete/reorder, quick presets like Argumentative or Narrative, suggestion chips, and layout options).
  - **Matching**: Multiple prompt-target pairs with automatic letter/number connectors and bulk-paste support (`Left = Right`).
  - **Sentence Transformation**: Multiple rewrite items with base sentences, clue keywords, start/end prompts, and expected solutions.
  - **Translations**: Multiple translation sentences with source sentences, line allocations, and model translations.
  - **Picture Descriptions**: Multiple image prompts featuring local file browsing, URL or data URIs, captions, writing lines, and sample answers.
  - **Table Completions**: Tabular prompt builder with row/column adding, batch row generation, and cell toggling between prompt text and student fill-in blanks.
  - **Odd One Out**: Multiple concept/word clusters with intruder selection, points per intruder, and justification keys.
  - **Reading Comprehension**: Rich passage text area paired with multiple structured comprehension sub-questions and solution keys.
- **Movable Pedagogical Section Blocks (Competences, Criteria, Grading Scale & Custom HTML/WYSIWYG)**:
  - **Treat Sections as Flow Elements**: Competences/Curriculum Objectives, Assessment Criteria Rubrics, Grading Scale Conversion Tables, and Custom Rich-Content Blocks can be placed anywhere in the test question sequence (at the very beginning, between specific exercises, or at the end of the exam sheet) using the **📍 Place in Exam Flow** button or from the Edit menu and bottom action bar.
  - **Consistent Reordering & Numbering**: Section blocks can be dragged or moved with `▲`/`▼` controls like regular exercise cards without incrementing question numbering (Exercise 1, Exercise 2 remain strictly sequential).
  - **Custom HTML & WYSIWYG Rich-Text Blocks (`section_custom`)**: Insert custom blocks with seamless dual-mode editing:
    - **WYSIWYG Visual Mode**: Direct formatted editing with rich toolbar (headings H2–H4, paragraph, blockquote, code monospace, bold, italic, underline, strikethrough, superscript, subscript, alignment, bullet/numbered lists, tables, callout notices, writing lines, links, images).
    - **Pure HTML Code Mode**: Full-featured code editor with 1-click snippet buttons (*+ Table*, *+ Callout Box*, *+ 2 Columns*, *+ Writing Lines*, *+ Badge*, *+ Image Tag*), live real-time preview, and bidirectional synchronization with WYSIWYG mode.
    - **Card & Container Styling**: Collapsible Options panel allows customizing background tint (White, Light Slate, Soft Amber, Soft Blue, Soft Purple, Transparent), border style (Charcoal solid, dashed, double, Neobrutalist solid shadow, minimal, none), padding spacing (compact, standard, spacious), and toggles for printing title/instructions.
  - **PDF Document Inserts (`section_pdf`)**: Embed external PDF documents (reading passages, authentic articles, historical source documents, formula sheets, or answer sheets) directly into the test flow:
    - **Full Positioning Parity**: Place before Exercise 1 (as a test cover or reading source), in the middle (between specific questions), or at the end (as an appendix or detachable answer sheet) using `▲`/`▼` arrows or drag-and-drop handles without disrupting regular question numbering.
    - **Page Selection**: Choose between All Pages or specify custom page ranges (e.g. `1-2`, `1, 3`, `all`) with instant live validation.
    - **Page Layout & Orientation**: Choose between dedicated separate page(s) (`page-break-before` & `page-break-after`) or inline flow, Portrait or Landscape orientation, scaling (Fit Page A4, Fit Width, or Custom %), and individual toggles for exam title, instructions banner, page numbering, student exam, and teacher solution key.
    - **Interactive Thumbnails & Zoom**: In-editor horizontal thumbnail carousel renders client-side page previews with a click-to-zoom modal for verifying legibility.
    - **High-DPI Export Pipeline**: PDF.js extracts and renders pages at up to 300 DPI for crisp vector/raster printouts in Electron `Desktop.printPdf`, standalone HTML, and LibreOffice Writer (`.odt`) exports.
  - **Configurable Display & Presentation**: Section cards feature in-place options (Table/Grid, Badges, Bullet List, Compact Summary, Inline Grades), descriptions toggles, and live previews linked directly to the Resource Drawer tabs.
  - **Smart Duplicate Suppression**: Placing a section block inside the exam flow automatically suppresses duplicate header box rendering in print, PDF, HTML, DOCX, and Markdown exports.
- **Points, Scoring & Weighting Engine**:
  - Granular points per question item across all exercise types with live recalculation on item creation/removal.
  - Automated dynamic test total point calculation with balanced-score highlighting.
  - Criteria rubrics with custom coefficients for open questions and essays.
  - Persistent answer keys and scoring guidelines for all questions.
- **Multi-Source Database Integration & Auto-Persistence**:
  - **Test Banks (`user/custom-data/exercises/`)**: Integrated directly into [Manage Database](#manage-databasehtml) under Assessment & Curriculum (`testbanks`). Exercises have "Save to Database" toggled off by default; checking the toggle immediately writes the exercise to the custom database with toast confirmation.
  - **Learning DB & Lesson/Unit Pulling**: Pull vocabulary decks, quotes, gap-fills, grammar sets, and sentences directly into test questions. Pull vocabulary, phase objectives, and key concepts from either an individual Lesson Plan or an **Entire Unit Sequence** (aggregating vocabulary and teaching objectives across all constituent lessons).
  - **Unit Sequence Integration & Sequence Export**: Attach tests to named Unit Sequences alongside lesson plans, navigate sibling items via the Sequence Bar, manage sequence structure in the Sequence Manager, and export the **Entire Unit Sequence** to HTML Booklet (with TOC), printable PDF, Markdown, or JSON archive bundle directly from Test Creator.
  - **Criteria Database (`correction-criteria.js`)**: Pull evaluation criteria into exercise rubrics with pre-configured scales and weightings.
  - **Competence Bank (`competence-bank.json` / `descriptors.js`)**: Tag curriculum standards and CEFR descriptors to individual exercises.
  - **Random Test Generator**: Automatically generate randomized assessments by specifying themes, difficulty levels, target exercise types, and total point budgets.
- **Group A / Group B Variants & Anti-Cheating**:
  - 1-click automatic generation of scrambled test variants (Group A and Group B) with randomized question sequences and scrambled MCQ options.
  - Synchronized solution keys generated for both Group A and Group B.
  - **Variant Assignment Modes**:
    - **Alternating Roster**: Automatically alternates Group A and Group B alphabetically down the class roster.
    - **Seating Plan Adjacency**: Reads active seating plans from [Class Plan](#class-planhtml) and ensures adjacent desks receive opposite variants.
    - **Manual Matrix**: Interactive modal with student chips to toggle individual variant assignments.
- **Grade Sheet & Competence Portfolio Synchronisation**:
  - **Grade Sheet Registration**: Export test structure directly to [Grade Sheet](#grade-sheethtml) with full sub-criteria breakdown matching the test's individual exercises and criteria.
  - **Competence Portfolio**: Synchronizes exercise curriculum tags directly with [Competence Portfolio](#competence-portfoliohtml) for standards coverage tracking.
- **Universal Destination & Completion Workflow**: Prompts for an editable **File Name** before saving, offering direct export to **Print Folder (`user/to-print/`)**, custom file picker, or straight to **Document Editor** (for HTML and Markdown tests, saving directly to `user/document-editor/docs/` and opening instantly). Standard saves display the universal completion modal with **Open File**, **Open Folder**, and **Open with Document Editor**.
- **Print Preview & Multi-Format Exports**:
  - **Dedicated A4 Print Preview with Freeze Mode**: Realistic multi-page A4 document renderer with margins, header banner, student info box, exercise containers, and clean page breaks before printing. Features double-buffered background updates that eliminate white flashes and scroll jumping, an on/off **Freeze Preview toggle (`[Freeze]` / `[Frozen]`)** to pause live auto-rendering during continuous editing, a manual **Refresh button (`↻` / <kbd>F5</kbd> / <kbd>Ctrl+R</kbd>)**, and a subtle updating pulse indicator.
  - **Multi-Language Export & Live Preview Localization**: All export formats (HTML, Markdown, DOCX, ODT, Print/PDF, and Batch Class sets) and the live print preview dynamically adapt to the active app language (English, French, German, or Italian). Exam header labels, allowed materials presets, grading scale tables, criteria rubrics, instructions, and all 11 exercise types (word banks, MCQ hints, sentence starters, genre badges, translation notes, reading comprehension questions) render cleanly in the active language with instant live preview updating upon language change.
  - **Printable PDF**: High-resolution vector PDF export via native Electron print pipeline.
  - **Batch Student Copies**: 1-click batch generation exporting 1 pre-printed test sheet per student in the class roster, featuring their student name, ID, class, date, and assigned Group variant.
  - **Editable DOCX & LibreOffice Writer (.odt)**: Exact PDF parity formatting with resolved custom stylesheets (`user/export-css/*.css`), Word MSO page sections, embedded pictures (`Pictures/` in ODT), Neobrutalist cards, student metadata tables, and crisp ruled writing lines across open questions and essays.
  - **Markdown & Semantic HTML**: Clean structured markup with A4 sheet screen emulation, Lexend typography, ruled lines, and KaTeX math support.
  - **Universal Completion Modal**: Standardized dialog offering **Open File**, **Open Folder**, and **Open with Document Editor** (for HTML, Markdown, ODT, and DOCX files).
- **Per-Exercise AI Fill & Context Menu** *(Developer & Beta Features)*: Click **AI Fill** on any exercise card header, choose **Fill Exercise with AI…** in the card overflow menu, or right-click an exercise card (also offering Move Up/Down, Duplicate, Delete) to populate that exercise in-place using the local AI generator (`js/test-creator/tc-ai.js`).

---

### reference-builder.html

Modular reference manual and textbook builder organized by **Subjects → Reference Cards → Units → Items** (`user/references/`), with a **Customize → Terminology…** option to switch labels between *Unit / Item* (default), *Section / Block*, *Chapter / Entry*, *Section / Card*, and *Part / Element*.

#### Features
- **Subjects & Reference Library**: Create customizable subjects (English, French, Biology, History, etc.) and filter reference manuals by keyword, level, year, or sub-discipline.
- **Built-in & Custom Item Types**: Includes Definition, Rule/Grammar Point, Example, Tip, Warning, Procedure, Comparison Table, Picture/Diagram, Video Embed, Interactive Quiz (inline + `customQuizzes` bank importer), CMT Tool Link (`LinksService`), and Summary—plus a **Custom Item Type Builder** (`js/reference-builder/rb-item-types.js`) for custom fields, colors, and icons.
- **Selectable Hierarchy Terminology**: Choose between *Unit / Item* (default), *Section / Block*, *Chapter / Entry*, *Section / Card*, and *Part / Element* via **Customize → Terminology…** (`js/reference-builder/rb-terminology.js`). Updates UI labels, placeholders, context menus, and empty states live across EN, FR, DE, and IT.
- **Global Search & Deep Linking**: Indexed in `QuickSwitcher` (`Ctrl+K`) and Launcher Global Search, and deep-linkable via `cmt:reference:<manualId>[#<moduleId>]`.
- **4-Format Export**: Export to interactive **HTML** (self-checking quizzes), print-ready **PDF**, **Markdown (`.md`)**, and **OpenDocument Text (`.odt`)** with `ExportStylesService` themes.
- **Per-Item & Per-Unit AI Fill** *(Developer & Beta Features)*: Click the AI button on any unit in the outline or any item card header—or right-click a unit or item (`Fill Unit with AI…` / `Fill Item with AI…`)—to populate that item in-place using the local AI generator (`js/reference-builder/rb-ai.js`).

---

### document-editor.html

Multi-format desktop document editor and typesetting suite supporting **Typst (`.typ`)**, **Markdown (`.md`)**, and **HTML (`.html`)** with live multi-page vector preview, Monaco syntax highlighting, and native vector PDF compilation.

#### Features
- **Streamlined 4-Menu Navigation + Page Layout Popover & Compact Badges**: Cleanly categorized navigation bar structured into:
  - **File**: New Document, New Window (`Ctrl+Shift+N`), Open, Save, Save As, Save All, Rename, Merge/Split Documents, Version History, Pin Document, and **Export** (Native PDF Document, Word DOCX, LibreOffice Writer ODT, EPUB eBook, Audio `.wav`, standalone HTML, standalone Markdown, direct Print, Send Outline to Board Mindmap, and Send Words to Manage Database).
  - **Insert**: Tables with visual grid picker, Spreadsheet tables (`.ods`/`.xlsx`), Images, **Footnotes (`Ctrl+Alt+F`)**, Books excerpts, Universal Importer, Linked Documents (Master), and Generate Student Handout.
  - **Classroom**: Connect Class Roster, Insert Student Field, Toggle Student Preview, Batch Export (Mailposting), and Attach Reference PDF/File.
  - **Tools**: AI Studio (`Ctrl+Shift+A`), Read Aloud & TTS Voices, Clean Code (`Ctrl+Shift+F`), Look up in Dictionary (`Ctrl+Shift+D`), Snippets & Style Library, CSS Helper & Tutorial, and Editor Settings.
  - **Page Layout Popover**: Paper size, orientation, margins, page numbers, **running headers & footers**, **watermark text**, **footnotes placement** (end of document or bottom of each page in preview), typography, and image sizing.
  - **4-Mode Modals**: Core and tool modals support Modal / Docked / Floating / Detached OS Window modes via `SidePanelController`.
  - **On-Demand Stylesheet Panel**: The `#css-panel` strip is collapsed by default to maximize vertical editing space, toggleable at any time via a dedicated `{ } CSS` button or the Layout menu.
  - **Live Preview Element Inspector & CSS Style Drawer (`#de-inspector-pill`)**: Clicking any element in the preview highlights the element, locates its source line in the code editor and matching rules in the stylesheet, and opens a floating Light Neobrutalist inspector pill with a collapsible drawer (also detachable into an always-on-top window). Includes an interactive **Ancestor Breadcrumb** to inspect parent elements, an **Edit** tab (selector targets, typography, surface, spacing, custom `property: value` declarations with instant 60fps preview updates), an **All Styles** cascade tab showing every influencing rule (inline `style`, custom CSS including nested `@media`/`@supports` rules, document/base stylesheets, inherited ancestor styles, and CSS variables with overridden declarations struck through), and a filterable **Computed** styles tab.
- **Multi-Tab & Multi-Window Document Architecture**:
  - Open multiple documents in tabs inside a single window (`js/document-editor/de-tabs.js`) with dirty indicators and unsaved-close protection, alongside full multi-window support.
- **WYSIWYG Editing for HTML & Markdown**: Visual editing mode works for both HTML and Markdown (`.md`) documents with automatic HTML-to-Markdown round-trip serialization (`deHtmlToMarkdown`). Typst (`.typ`) remains compiled vector preview.
- **Language-Aware Spellcheck (`js/document-editor/de-spellcheck.js`)**: Status-bar toggle and language selector (`Auto`, `EN`, `FR`, `DE`, `IT`) applied across editor and WYSIWYG surfaces.
- **Footnotes & Word Gloss Footnotes (`js/document-editor/de-footnotes.js`)**: Standard Markdown footnotes (`[^id]` + `[^id]: definition`, including multi-line continuations, repeated references, and inline Markdown/KaTeX) and semantic HTML footnote markup with a 4-mode **Footnotes** manager modal (insert, jump to ref/def, delete, renumber `1..N`), clickable preview navigation with backlinks, export parity (PDF, HTML, DOCX, ODT, EPUB), and **Word Gloss as footnotes** display mode sharing the same numbering and layout architecture.
- **Modularized Architecture**: Split the former monolithic `de-files-and-exports.js` into focused modules: `de-files-and-exports.js`, `de-exports.js`, `de-page-layout.js`, and `de-wysiwyg-and-inspector.js`.
- **Multi-Window Document Architecture & Session Restoration**:
  - Open multiple documents simultaneously in independent windows (via File menu **New Window**, the file browser **New Window** action, or directly from File Manager / Launcher).
  - Collision prevention: Opening a file that is already loaded in another window brings that window to the front and focuses it, preventing duplicate conflicting edits.
  - Session recovery: All open document windows and their active files are saved and restored across app restarts and crash recovery.
- **Triple Format Switcher (`MD` / `HTML` / `TYP`) & ODT Mode**: One-click format toggle in the navigation bar dynamically switches Monaco language grammars, toolbar actions, and compiler pipelines, with full round-trip editing and in-place saving for LibreOffice Writer (`.odt`) files.
- **LibreOffice Integration (.odt & .ods)**:
  - **Open, Edit & Save LibreOffice Writer (.odt)**: Open `.odt` documents from disk, via drag-and-drop, or through the "Open with Document Editor" action in export popups. Extracts document structure into Markdown with live preview, preserves page size, margins, and typography, and saves directly back into the `.odt` file with `Ctrl+S`.
  - **Export to LibreOffice Writer (.odt)**: Package any document into standard ODT format with styled headings, lists, tables, links, and page geometry.
  - **Insert Spreadsheet Tables (.ods & .xlsx)**: Insert tables from LibreOffice Calc and Excel workbooks directly at cursor via **Insert & Format > Insert Spreadsheet (.ods, .xlsx)…** or drag & drop.
  - **Suite-Wide LibreOffice Calc (.ods) Export**: Export student grade sheets, class comparisons, exam timetables, participation logs, database tables, and lesson activity matrices directly to native `.ods` workbooks across Grade Sheet, Schedule Maker, Participation Tracker, Manage Database, Lesson Creator, and Database Converter.
- **Typst Typesetting Engine (`.typ`)**:
  - Offline WebAssembly compilation powered by `@myriaddreamin/typst.ts` with bundled OpenType Math and Serif fonts (`NewCMMath`, `NewCM10`, `LibertinusSerif`, `DejaVuSansMono`).
  - Native mathematical formula layout (`$ ... $`), multi-column grids (`#grid(...)`), assessment rubrics (`#table(...)`), term definitions (`/ Term:`), and page setup directives (`#set page(...)`, `#set text(...)`).
  - Native vector PDF compilation directly from the Typst compiler for crisp, high-resolution printable handouts and exam papers.
- **Markdown & KaTeX (`.md`)**: Full GFM markdown support with LaTeX maths rendering (`$inline$` and `$$display$$`), checklists, and table formatting.
- **HTML & Custom CSS (`.html`)**: Semantic HTML markup with inline stylesheets, custom layout rules, print-ready page breaks, and **HTML Element Folding** in Monaco (`html.worker` + tag folding provider with always-visible chevrons and Collapse/Expand All context actions).
- **External CSS & JS Linking (`js/document-editor/de-external-assets.js`)**: Link external `.css` stylesheets and `.js` scripts via `<link rel="stylesheet" href="...">` and `<script src="...">` from `Documents`, `Stylesheets`, or disk using the **External CSS / JS** manager in `#css-panel-header`. External CSS is automatically scoped to `#preview-content` for safe live preview and resolved in PDF export and the JS sandbox.
- **Master Document Linking (`js/document-editor/de-master-doc.js`)**: Compose modular master documents from multiple child `.md` or `.html` files using `<!-- cmt:include path="..." pagebreak="true" -->` directives, managed via **Insert > Linked Documents (Master)…** and a live `[Master: N]` nav badge with ordering, page-break toggles, cycle detection, and unified Preview/PDF assembly.
- **Merge & Split Documents (`js/document-editor/de-merge-split.js`)**:
  - **Merge Documents…** (File menu): Combine 2+ documents (including their CSS stylesheets, JS scripts with optional IIFE scope isolation, and external links) into a single `.html` or `.md` document.
  - **Split Document…** (File menu): Split a document by manual right-click **Split Markers** (`<!-- cmt:split -->`), headings (`H1`/`H2`), page breaks, or `<section>`/`<article>` tags, optionally separating CSS and JS into shared external `.css`/`.js` files and generating a linked Master Document.
- **Cross-App Tagging, Linking & Curriculum Integration (Section 3.D)**:
  - **Class Group Linking (`cmt:class:<classId>`)**: Tag documents directly to class curricula. The topbar displays a bold Neobrutalist `[CLASS: 10A]` badge (or `[+ CLASS]`) with a 1-click dialog to link, change, or unlink classes, automatically syncing with class resource lists and Mailposting rosters.
  - **Generate Student Handout from Lesson Plan (`cmt:lesson:<filename>`)**: Access **Generate Student Handout…** from the Insert or File menu to browse saved lesson plans in `user/lessons/`. Configurable options extract lesson learning objectives, clean vocabulary definition tables, guided phase activities with student answer spaces, and homework/extension tasks directly into structured Markdown or semantic HTML at cursor or as a full document, establishing a bidirectional link in `LinksService`.
  - **Grade Sheet Deep-Link Quick Launcher (`cmt:grade:...`)**: When a document serves as an examination paper, answer key, or marking rubric linked to an evaluation, the topbar renders a `[GRADE SHEET: Test Name]` quick launcher to jump straight into student grading in Grade Sheet.
  - **Reference PDF & File Attachments (`cmt:file:...`)**: Header displays an `[ATTACHED PDF: Name]` / `[ATTACHED FILE: Name]` badge to open reference documents in the default system viewer while writing. Attach external files via **Attach Reference PDF / File…** in Insert and File menus.
  - **Convert Outline to Board Mindmap (`cmt:board:<filename>`)**: In Export and File menus, **Convert Outline to Mindmap…** parses document headings (`#`, `##`, `<h3>`, etc.) and list items (`-`, `*`, `1.`, `<li>`) into an interactive Neobrutalist modal selector. Teachers can customize the central topic, filter elements (Select All, Deselect All, Headings Only, or individual branches), choose between Radial/Starburst or Horizontal Tree layouts, and generate a branching Constellation session on [Board](#boardhtml) saved to `user/mindmaps/` with automatic bidirectional linking in `LinksService` and 1-click launch.
- **Live Preview-to-Code & CSS Inspector**: Click any element in the live preview (headings, paragraphs, inline formatting, tables, images, math formulas) to immediately locate and highlight its source code in Monaco, and automatically open and highlight matching stylesheet rules in the CSS Editor panel. Also pre-fills the Quick Rule selector for rapid styling.
- **Preview Pane Zoom & Exact PDF Toggle**: Floating Light Neobrutalist zoom bar in the preview pane (`25%` to `250%`, `100%` reset, and **Fit to Width**), `Ctrl + MouseWheel` zooming with persistent zoom level in `localStorage`, plus an **Exact PDF** toggle that renders pixel-accurate `printToPDF` pages via PDF.js directly inside the split preview pane.
- **Dictionary Lookup (`Ctrl+Shift+D`)**: Look up any selected word or expression directly in [Dictionary](#dictionaryhtml) via right-click in Monaco editor, floating selection pill in the live preview, the Tools navigation menu, or global shortcut <kbd>Ctrl+Shift+D</kbd>. Opens or focuses a single reusable companion dictionary window without cluttering the desktop, automatically trimming surrounding punctuation and formatting.
- **Offline AI Studio (`Ctrl+Shift+A`)**: Open the Light Neobrutalist Ask AI popover (`js/pages/document-editor-ai.js`) powered by local offline SLMs (`SlmService`) from the Tools navigation menu, the Preview floating selection pill, the HTML WYSIWYG toolbar, or <kbd>Ctrl+Shift+A</kbd>. Captures selected text from Code, WYSIWYG, or Preview, supports one-click quick prompts (*Meaning*, *Explain*, *Translate*, *Example*, *Synonyms*, *Antonyms*), Brief/Long & word-limit controls, streaming generation with **Go on**, **Copy**, **Insert**, and **Replace** actions, and direct access to the Offline AI Models Manager.
- **Unified Snippets & Style Library (`Ctrl+Shift+L`)**: Centralized modal merging syntax cheat-sheets (Typst, Markdown, HTML, KaTeX math, Mailposting tokens), reusable text snippets, and custom CSS style rules (Callout boxes, table themes, exam notices) with instant search, category filtering, in-place **Edit** and **Delete** actions for custom entries, one-click `+ Insert` at cursor, and `+ Apply to Document CSS`.
- **Interactive CSS Helper & Tutorial (`js/document-editor/de-css-helper.js`)**: Accessible via the **CSS Helper** button in the `#css-panel` bar or **Tools > CSS Helper & Tutorial…**, providing a Light Neobrutalist modal with four tabs: **CSS Basics Tutorial** (rule anatomy, visual Box Model diagram, units guide, and editor workflow), **CSS Styles & Properties** (30+ properties across Typography, Colors, Spacing, Borders, Layout, Tables, and Print with clickable option values that load directly into Quick Rule or apply to CSS), **HTML Tags & Options** (14+ tags with attributes/styles, meanings, and `+ Insert Tag`), and **Selectors & Patterns** (`tag`, `.class`, `#id`, combinators, `:nth-child`, `@media print`).
- **Clean Code Formatter Popover (`js/document-editor/de-code-formatter.js`)**: Clicking **Clean Code** in the **Tools** menu or the CSS editor bar opens a Light Neobrutalist popover (`#clean-code-popover`) with persistent toggles for **CSS**, **HTML** (enabled in HTML documents), and **JS** (`scriptEditor`), formatting selected editors cleanly with 2-space indentation while preserving strings, comments, and undo history.
- **Mailposting Batch Generation**: Connects class rosters (`class-groups.js`) to dynamic document templates with student placeholders (`{{student.fullName}}`, `{{student.id}}`, `{{class.name}}`, `{{datetime.today}}`). Exports single merged or separate individual PDFs for each student.
- **Per-Document Mini Database (`Mini DB`)**: Collapsible panel alongside **CSS Editor** and **Script Editor** for defining custom fields and records saved directly inside the document (`<script type="application/json" data-cmt-mini-db="true">`). Supports copy/paste or file import from Excel (`.xlsx`), LibreOffice Calc (`.ods`), and CSV/TSV (`Paste / Import…` or direct `Ctrl+V` in the table) with automatic delimiter detection and Replace/Append modes, per-column ascending/descending sorting, and an Excel-style cell fill handle (drag or double-click to fill and auto-increment numbers/labels, or hold `Ctrl` to copy verbatim). Click any field tag (`{{db.field}}`) to insert it at the cursor (in code or HTML WYSIWYG mode, and via the Mailposting Field Picker), preview any record live, or batch-export all records to PDF, DOCX, HTML, or Typst.
- **Schedule Maker Sorting & Indexing for Mini DB Export (`js/document-editor/de-schedule-sort.js`)**: When batch-exporting a **Mini Database**, optionally select one or more saved **Schedule Maker** files (`user/schedules/schedule-*.js`) via checkbox chips to merge and sort students from several classes chronologically by session date and exam start time (unmatched records stay at the end in original order without mutating the Mini DB table). Matches students by persistent roster **UUID** first (stored on Schedule Maker student items and `group.memberDetails`) with accent-insensitive name fallback for legacy schedules or manual rows. Exposes a unified `{{schedule.index}}` plus `{{schedule.date}}`, `{{schedule.prepStart}}`, `{{schedule.examStart}}`, `{{schedule.examEnd}}`, `{{schedule.room}}`, `{{schedule.session}}`, and `{{schedule.title}}` placeholders across Batch Preview, Combined/Continuous exports, and Separate Files (prefixed with zero-padded `01_`, `02_`, ...).
- **Direct Cross-App Ingestion**: Accepts documents exported straight from other suite tools (Manage Database, Test Creator, Lesson Creator, Planner, Database Converter) via the Universal Destination Modal. Incoming files are saved directly into the teacher's document library (`user/document-editor/docs/`), registered in the document sidebar, and opened immediately with inline stylesheets extracted and live preview active.
- **Book Text Import**: Browse and extract text passages directly from `custom-data/books/` (`.epub`, `.html`, `.txt`) into active documents.
- **Presentation Mode**: Broadcasts clean, live-rendered vector SVGs or HTML previews to secondary display monitors or classroom beamers.
- **Live Outline / TOC Sidebar (`js/document-editor/de-outline-panel.js`)**: Toggleable sidebar parsing Markdown (`#`), HTML (`<h1>`-`<h6>`), and Typst (`=`) headings with click-to-jump navigation and one-click **TOC** insertion at the cursor.
- **Live Status Bar (`js/document-editor/de-status-bar.js`)**: Displays real-time word count, character count, estimated reading time, page count, and cursor line/column position.
- **Interlinear Word Gloss (`js/document-editor/de-word-gloss.js`)**: Optional wordbank-backed interlinear or footnote translations with customizable font, spacing, color, batch **Tag Mode (Add to List)** with DB/AI autofill, and **Individual Tags Edit** mode.
- **Export Options**: Export to native vector PDF, DOCX, LibreOffice Writer (`.odt`), EPUB (`.epub`), Audio (`.wav`), standalone HTML (`.html`), standalone Markdown (`.md`), or direct **Print…**, with automatic document metadata and PDF title reflection matching the actual file title.

---

### viewer.html

Dedicated desktop **Viewer & Annotator** designed for classroom worksheets, textbooks, ebooks, notes, and reading materials across **PDF, images, EPUB, HTML, TXT, and Markdown (`.md`)**.

#### Features
- **Multi-Format Support**:
  - **PDF (`.pdf`)**: Offline high-DPI rendering powered by Mozilla PDF.js with continuous vertical scroll, zoom controls, selectable text layer, and non-destructive sidecar annotations.
  - **Images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`, `.svg`, `.avif`)**: Zoom, pan, annotate, and present on secondary display.
  - **EPUB (`.epub`)**: Built-in zero-dependency EPUB reader with chapter/TOC sidebar navigation, embedded image extraction, and chapter stepping.
  - **HTML (`.html`, `.htm`, `.xhtml`)**: Sandboxed HTML rendering preserving embedded styles with script isolation and dictionary text selection.
  - **Markdown (`.md`, `.markdown`) & Plain Text (`.txt`)**: Rendered Markdown with KaTeX math support and a Raw/Rendered toggle; clean TXT reader with line-wrap and monospace toggles.
  - **Web Browser Mode (`?url=...`)**: Built-in web browser (replaces legacy `web-viewer.html`) powered by `<webview>` in Electron (with sandboxed `<iframe>` fallback in browsers). Includes Back/Forward/Reload controls, address/search bar, loading status dot, **Anti-Ad toggle** (offline ad/tracker request blocking + cosmetic hiding on the isolated browser partition), **Save to Database** (toolbar button and right-click on selected text), **AI Studio** popover (analyze selected text or current page excerpt and save answers to the database), Copy URL, Save to Bookmarks, and Open in Default Browser.
- **Dictionary Lookup (`Ctrl+Shift+D`)**: Select any text on a page, document, or inside text notes to display a floating Light Neobrutalist lookup pill. Also accessible via the **Files** dropdown menu and header **Dictionary** button (<kbd>Ctrl+Shift+D</kbd>) to search words in [Dictionary](#dictionaryhtml).
- **Fast In-Document Search (`Ctrl+F`)**: Instant top-bar search box for PDF, EPUB, Markdown, HTML, and TXT documents. Pre-indexes pages in the background and opens a Light Neobrutalist results popover displaying each matched **word** pill, page/chapter badge, and full surrounding **sentence** with highlighted keywords; clicking any match or pressing <kbd>Enter</kbd> / <kbd>Shift+Enter</kbd> jumps straight to the occurrence and highlights it in the document.
- **Read Aloud (Hybrid TTS)**: Listen to PDF pages, EPUB chapters, Markdown, TXT, and HTML documents via the toolbar **Read Aloud** / **Pause** / **Stop** controls (with automatic page/chapter advancement) or read any highlighted selection directly from the floating selection pill. Supports Offline Piper Neural TTS and System Web Speech fallback via the **Voices** modal (`Files -> TTS Voices…`).
- **Interactive Annotation Engine (PDF & Images)**:
  - **Pen**, **Highlighter**, **Text Boxes**, **Eraser & Undo** (`Ctrl+Z`, `Ctrl+Y`), and **Laser Pointer (`L`)** (available across all formats).
- **Suite-Wide Context Menu & Modal Shortcuts**:
  - Direct opening from **File Manager** (`pages/file-manager.html`) and **Launcher** (`launcher.html`) via "Open in Viewer ↗" buttons and right-click context menus.
  - **Board** (`pages/board.html`) & **Document Editor** (`pages/document-editor.html`): Right-click images to open in Viewer.
  - **Export Modal, Quick Switcher & Tag/Link Preview**: Direct "Open with Viewer" shortcuts.
  - Double-click on `.pdf`, `.epub`, or image rows in File Manager launches Viewer immediately.
- **App File Search Modal**:
  - Top "Files" menu contains **Search App Files...**, scanning user folders (`user/`, `user/to-print/`, `user/doceditor/`, and custom export roots) with folder tabs and format filter chips (`All`, `PDF`, `Images`, `EPUB`, `HTML / MD / TXT`).
- **Non-Destructive Sidecar Persistence**:
  - Annotations are stored as normalized vector coordinates `[0.0, 1.0]` in companion `.cmt-annot.json` files, leaving original PDFs 100% untouched while allowing annotations to be reloaded and edited anytime.
- **Multi-Window PDF Architecture & Collision Protection**:
  - Open multiple PDF documents simultaneously in separate windows (via Files menu **New Window** (`Ctrl+Shift+N`), the App PDFs search list **New Window** action, or directly from File Manager).
  - Collision prevention: Selecting a PDF that is already open in another window smoothly focuses the existing window with a toast notice, avoiding duplicate conflicting instances.
  - Session recovery: Active windows and opened PDFs are fully restored on restart.
- **Projector Presentation Mode**:
  - Detached secondary window mirroring the exact dimensions, visible area, vertical/horizontal scrolling, zoom, inking, and text notes in real-time without toolbars or distractions (matching the Board mirrored view architecture with letterbox/pillarbox clip framing and 60fps composite transform sync).
  - Classroom focus hotkeys: `B` (Blackout screen), `W` (Whiteout screen), and arrow/page keys for slide navigation.
- **Export Options**:
  - Export flattened high-resolution annotated PDF via native Electron print pipeline.

---

### how-to.html

Built-in comprehensive user manual and data directory reference map for the entire Class Management Tools suite.

#### Features
- **Neobrutalist Search Modal (`Ctrl+K` / `/`)**: Fast instant search modal that queries all tools, section overviews, accordion guides, and saved storage paths without disrupting or collapsing sidebar navigation.
  - Features real-time keyword scoring, category badges, context preview snippets with highlighted query terms, and full keyboard navigation (`↑`/`↓` to navigate, `Enter` to open, `Esc` to close).
  - Automatically scrolls to matching topics, expands relevant accordions, and highlights the target section with a visual pulse animation.
- **Tool-by-Tool User Manual**: Structured documentation for every tool with setup steps, feature explanations, and configuration tips.
- **Storage Location Inspector**: Interactive "Saved In" panel detailing local paths for every tool with direct **Open folder** and **Reveal folder** native desktop actions.
- **Batch Accordion Controls**: One-click **Expand all** and **Collapse all** actions with persistent sidebar synchronisation.

---

### data-location.html

*Legacy configuration page.* Storage, backup, and sync settings are now integrated directly into the **Storage & Sync tab** of [General Config](#general-confightml).

---

### Unified Colour Picker (`js/shared/color-picker.js`)

All tools share a single Light Neobrutalist colour picker popover (`window.UnifiedColorPicker`) that replaces native OS colour dialogs and ad-hoc swatch popovers:
- **Full Colour & Opacity Control**: Interactive 2D Saturation/Brightness canvas, Hue slider, checkerboard-backed **Opacity (`0%–100%`)** slider with percentage input, and live Hex / `rgba(...)` text input.
- **Presets, Saved Named Colours & Recent Colours**: Includes built-in Light Neobrutalist and tool-specific presets, a **Saved Colours** section where you can save colours with custom names (persisted across all apps), and a **Recent** row of recently used colours.

---

<p align="center">
  <strong>Class Management Tools</strong> — Built for Teachers. Offline-First & Privacy-Focused.
</p>
