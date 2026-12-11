# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.11] - 2026-12-11

### Added
- **Grouped Chat Profiles:** the model picker now separates **Your Profiles**, **Free no API Key**, and **Free with API Key**; the active profile is bold and full profile IDs are available as tooltips.
- **Recursive Flint v1.1 (via OpenRouter):** added `openrouter-recursive-flint-v1-1-free`, keyed with `OPENROUTER_API_KEY`.

### Changed
- **Bundled Profile Catalog:** the catalog now ships 15 profiles after replacing delisted entries, and the duplicated NVIDIA profile ID was corrected.
- **API Key Prompts:** Suggestio now prompts only for the active chat profile's key and refreshes key badges after edits or deletions.

### Removed
- **Delisted Profiles:** removed llm7, Kilo dots, Mistral Ministral 14B, OpenRouter Cohere North Mini Code, and the two Hugging Face profiles.

### Fixed
- **Keyless Profiles:** requests from profiles without an API key no longer send an empty `Authorization` header, restoring the default Kilo Nemotron and Blockrun profiles.
- **Workspace Path Safety:** centralized workspace containment now rejects absolute paths, blocks sibling-prefix escapes, and returns read errors instead of overwriting files blindly.

### Security
- **Dependency Audit:** cleared all 13 npm audit findings via in-range transitive updates, including dompurify, minimatch, glob, cross-spawn, and ws; `npm audit` now reports zero vulnerabilities.

## [0.1.10] - 2026-11-14

### Added
- **Damaged Tool Call Narrative:** when a tool call arrives with unparseable arguments, the chat now answers with the real parse error and the parameters the call would have needed, in a four-line self-correction narrative — the call is never executed.
- **MiniMax M3.1 Flash (via NVIDIA NIM):** the M3 generation returns as `minimaxai/minimax-m3.1-flash` after its predecessor went end of life in September — keyed with `NVIDIA_API_KEY`.
- **Poolside Laguna XS 2.1 (via NVIDIA NIM):** Laguna returns as `poolside/laguna-xs-2.1`, now served on NVIDIA NIM after the OpenRouter route was discontinued — keyed with `NVIDIA_API_KEY`.

### Changed
- **Keyless-First Documentation:** the README hero, intro and Quick Start now lead with the no-signup, no-API-key path, and the marketplace listing carries the same clause.
- **Toolchain:** CI migrated to Node 24 with native Node 24 actions, jest bumped to 30.5.2, and coverage collection restored.

### Removed
- **vsix Payload Trim:** the packaged extension drops from 141 to 16 inner files (1.29 MB -> 1.07 MB) by ignoring build sources, test suites and scripts the esbuild bundle never loads; packaging now goes through the canonical @vscode/vsce.
- **Paid-only Ollama Cloud Profiles:** Ollama's free plan ended on November 9, 2026 — the two bundled Ollama Cloud profiles now require a paid account and drop from the config.
- **Unreachable Muse Glimmer 30B:** the NVIDIA NIM serving endpoint has returned HTTP 404 for days; the model still appears on NVIDIA's web catalog, but a bundled profile that 404s for every user contradicts the free set.

## [0.1.9] - 2026-11-03

### Added
- **New Providers:** Blockrun (`blockrun-nvidia-lightning-noapikey` — NVIDIA's Nemotron 3.5 Lightning, no API key required) and Kilo Gateway (`kilo-dots-3-note-preview-noapikey` and `kilo-nvidia-nemotron-3-5-super-vl-noapikey` — both no API key required), plus NVIDIA's Nemotron 3.5 Super VL configuration.
- **Per-Profile Max Tokens:** New optional Max Tokens (max_tokens) field in both the add and edit profile forms. Set it to send the provider's max_tokens explicitly; leave blank to use the provider default.

### Security
- **Dependency Audit Sweep:** Patched dompurify (3.4.17) and zod (4.6.7) and cleared the remaining npm audit findings via an override matrix — 44 -> 0 without forced downgrades.

### Changed
- **Default Chat Profile:** Suggestio now defaults to the Kilo Gateway profile `kilo-nvidia-nemotron-3-5-super-vl-noapikey`.
- **Webview Modularization:** Chat rendering decomposition into dedicated segment modules (message, content, reasoning, tool-call, confirmation), profile selector and chat manager extraction, direct DOM node construction, and a large coverage deepening pass.
- **CI Runner:** Pinned to ubuntu-24.04 (Playwright 1.58 lacks an Ubuntu 26.04 matrix entry).

### Removed
- **Unavailable / Rate-Limited Profiles:** OpenRouter Nex AGI n2.5-pro, OpenRouter NVIDIA Nemotron free, Poolside Laguna, and stale endpoints from the bundled config.
### Fixed

- **Write Tool Parent Directories:** write_file now creates missing parent directories — previously writing into a folder that did not exist failed with ENOENT on every platform (first surfaced through Windows testing).
- **Malformed Tool Call Arguments:** Tool calls whose arguments arrive truncated or improperly quoted are now repaired instead of being persisted, so a single malformed model output can no longer deadlock the conversation with provider-side validation errors on every follow-up request; the agent's schema check then guides the model to correct itself.
- **Z.ai Key Identifier:** The z.ai domain now generates the ZAI_API_KEY identifier.

## [0.1.8] - 2026-09-19

### Added
- **Continue Generation:** When the message input is empty and the conversation already has history, pressing **Enter** (or the send button) is now interpreted as **"continue"** instead of being a no-op — the agent re-runs against the existing chat history (a previously truncated assistant message stays in place) and extends the response, with **no new user message** added. (Separate from the "Continue" button shown on max-iteration halts.)
- **New Free Model: Z.ai GLM 4.7 Flash:** Added `z-ai-glm-4-7-flash` profile for Zhipu AI's GLM 4.7 Flash via the `api.z.ai` endpoint.
- **New Free Models via OpenRouter:** Added `openrouter-cohere-north-mini-code-free`, `openrouter-nex-agi-nex-n-2-5-pro-free`, and `openrouter-nvidia-nemotron-3-super-120b-a12b-free` profiles.
- **New Free Model: NVIDIA Meta Muse Glimmer 30B:** Added `nvidia-meta-muse-glimmer-30b` profile via NVIDIA NIM.
- **Model Refresh:** Updated Groq, Hugging Face, Mistral, and PublicAI profiles to current generations (Qwen 3.8 27B, GLM 5.3, Ministral 14B 2512, Apertus v1.5 70B).

### Changed
- **Default Completion Profile:** Updated the default inline completion profile from `mistral-devstral-small-2512` to `groq-qwen-qwen3-8-27b`.
- **Prompt Context Renaming:** Renamed the `ContextBuilder` abstraction to `PromptContextBuilder` (`IPromptContextBuilder` / `buildPromptContext`) for clearer intent.
- **Webview Icon Centralization:** Consolidated overlay SVG icons into a shared `icons` module (DRY).
- **UI Polish:** Improved long-text wrapping (`overflow-wrap: anywhere`) across message bubbles, tool call/confirmation bubbles, and history overlay titles.

### Removed
- **Retired Models:** Removed profiles for discontinued endpoints: `ollama-minimax-m3`, `openrouter-minimax-m3-free`, `openrouter-stealth-ox-alpha`, `nvidia-stepfun-ai-step-3-7-flash`, `nvidia-minimaxai-minimax-m3`, `mistral-medium-3-5`, `mistral-devstral-2512`, `mistral-devstral-small-2512`, `huggingface-zai-org-glm-5-2-zai-org`, and `publicai-apertus-v1-5-70b-thinking`.

### Fixed
- **Sparse Tool Call Compaction:** Guarded against holey `tool_calls` arrays in the OpenAI stream handler — some models (e.g. qwen, devstral, Nemotron) emit tool call indexes out of order, which produced `null` entries that the API rejected with `ChatCompletionMessageToolCall` errors. Sparse entries are now filtered out before pushing the message.
- **Webview Listener Leak:** Global `message`/`focus`/`click` listeners are now registered as named handlers and removed via a new `dispose()`, preventing leaks across repeated webview lifetimes.

## [0.1.7] - 2026-08-22

### Added
- **Chat Session Deletion:** Added direct session deletion functionality to the chat history panel with a clean UI button in the bottom-right corner to prevent text overlap.
- **Full Prompt Tooltip:** Added full prompt hover tooltips to items in the chat history panel for better visibility of long prompts.
- **New Free Model: NVIDIA Nemotron 3.5 Lightning 30B A3B:** Added configuration support for NVIDIA's Nemotron 3.5 Lightning model via NVIDIA NIM.
- **Robust Malformed Session Error Handling:** Added comprehensive error handling and validation for saved chat session data to prevent UI crashes on corrupted history files.

### Changed
- **Default Chat Profile:** Updated default active chat profile from `mistral-devstral-2512` to `gemini-3-5-flash-lite`.
- **Model Refresh:** Replaced Groq Llama 3 70B with Qwen 3.6 27B (`groq-qwen-qwen3-6-27b`) and updated PublicAI profile to `publicai-apertus-v1-5-70b-thinking`.
- **Max Saved Sessions:** Increased default `maxSavedChatSessions` from default to 10 for better history retention.
- **Chat Command Refactoring:** Decomposed legacy chat handler monolith into clean, dedicated command handlers (`AgentCommandHandler`, `CompletionCommandHandler`, `HistoryCommandHandler`, `ProfileCommandHandler`, `ToolCommandHandler`) with dependency injection and full test coverage.

### Fixed
- **Stream Handler Tool Call Splitting:** Prevented OpenAI stream handler from incorrectly splitting tool calls on whitespace-only chunks (such as newlines), fixing multi-tool agentic loops with models like NVIDIA Nemotron 3.5 Lightning.
- **E2E Environment Fix:** Stripped `ELECTRON_RUN_AS_NODE` from spawned VS Code processes in e2e tests.

## [0.1.6] - 2026-07-25

### Added
- **Loading Spinner for Chat History:** A new overlay with a spinner is now displayed when loading a saved chat session from history, providing clear visual feedback that the operation is in progress.
- **New Free Model: Poolside Laguna S 2.1:** Added `openrouter-poolside-laguna-s-2-1-free` profile for OpenRouter access to the new free Poolside coding model.
- **New Free Model: Ollama Gemma 4 31B:** Added `ollama-gemma4-31b` profile for Ollama Cloud access to Gemma 4 31B.
- **New Free Model: NVIDIA StepFun Step 3.7 Flash:** Added `nvidia-stepfun-ai-step-3-7-flash` profile via NVIDIA NIM.

### Changed
- **Default Chat Profile:** Switched the default active chat profile from `gemma-4-31b-it` to `mistral-devstral-2512` for improved out-of-the-box experience.
- **Model Refresh:** Updated Gemini profile from `gemini-3.1-flash-lite-preview` to the stable `gemini-3.5-flash-lite`.
- **Model Refresh:** Replaced `ollama-qwen3-480b` with `ollama-minimax-m3` for better performance.
- **Architectural Decoupling:** Extracted internal system constants (e.g. `EVENT_BUS_MAX_LISTENERS`) into a dedicated `src/constants/system.ts` module, separated from user-facing configuration constants.
- **UI Polish:** Modernized chat overlay background transparency and typography for a cleaner look.

### Removed
- **Retired Models:** Removed `ollama-devstral`, `ollama-devstral-small`, and `openrouter-gemma-4-31b-free` profiles (endpoints no longer on the free tier).

### Fixed
- **Gemini Tool Calling:** Preserved Google's `thought_signature` (`extra_content`) in tool calls so multi-turn agentic flows with Gemini models no longer break.

## [0.1.5] - 2026-07-12

### Added
- **Improved Stop Icon:** Replaced the text-based stop button with a native SVG icon for a more consistent UI.
- **Enhanced Discovery:** Added "agent" and "assistant" keywords to improve visibility in the VS Code Marketplace.

### Changed
- **Model Configuration:** Updated default active chat profile to Gemma 4 31B and refined the llm7.io model offerings for better variety and performance.
- **Command Refinement:** Renamed "Select Completion Profile" to "Configure AI Models" (`suggestio.configureLlmProfiles`) to better reflect its broader purpose.
- **Documentation:** Updated README to accurately describe the available models via llm7.io.

## [0.1.4] - 2026-07-07


### Added
- **Comprehensive Chat Testing Suite:** Introduced granular unit tests for `ChatCommandHandler`, `ChatWebviewEventBridge`, `ChatWebviewViewManager`, `ChatWebviewViewProvider`, `ProfileMetadataProvider`, and `CompletionProvider`.
- **`ChatCommandHandler`:** New dedicated handler for orchestrating webview messages and agent interactions.
- **`ChatWebviewEventBridge`:** New bridge for decoupled communication between the webview and the extension host.
- **`ProfileMetadataProvider`:** New specialized provider for managing LLM profile metadata for the UI.
- **Inline Completion E2E Tests:** Added comprehensive end-to-end tests for inline completions using Playwright.

### Changed
- **LLM Profile Optimization:** Updated default LLM profiles by pruning obsolete models and introducing new alternatives to improve out-of-the-box experience.
- **Event System Refactor:** Enhanced `EventBus` to support `IDisposable` on one-time listeners and improved type safety for event emission.
- **Global Type Safety:** Migrated event identifiers to constants (`APP_EVENTS`) project-wide to eliminate string-literal errors.
- **Architectural Decoupling:** Refactored `ChatWebviewViewProvider` by extracting command handling and metadata management into specialized services.
- **UI Refinements:** Improved chat interface responsiveness and scrolling behavior in `chat.css`.

### Fixed
- Minor bug fixes in completion cancellation logic and event logging.

## [0.1.3] - 2026-06-15

### Added
- **Unit Testing Suite for LLM Components:** Introduced granular unit tests for the new request formatter, response parser, and stream handler.
- **Dedicated VS Code Config Provider:** Isolated configuration logic for better maintainability and decoupled testing.

### Changed
- **Architectural Decomposition of OpenAI Provider:** Broke down the monolithic `OpenAICompatibleProvider` into specialized, testable services (`OpenAIRequestFormatter`, `OpenAIResponseParser`, `OpenAIStreamHandler`).
- **Refined Security Guardrails:** Improved command validation and ignore management to allow modification of `.github` and `.gitignore` while maintaining strict protection for the internal `.git` directory.
- **Enhanced Documentation:** Updated README to emphasize Suggestio's lightweight design and minimal resource footprint.

### Fixed
- Improved path normalization for cross-platform compatibility in the ignore manager.

## [0.1.2] - 2026-06-09

### Changed
- Improved `agentDemo.gif` with larger characters for better readability.
- Renamed completion demo asset to `completionsDemo.gif` for clarity.
- Refined "Privacy & Security" documentation to emphasize agent guardrails and anonymization policies.
- Minor cleanup of redundant asset references in `package.json`.

## [0.1.1] - 2026-06-08

### Fixed
- Updated extension description in `package.json` to accurately reflect its capabilities as an autonomous coding agent.

## [0.1.0] - 2026-06-08

### Added
- **Autonomous Agent Framework:** A core agentic loop (`src/agent/agent.ts`) that can autonomously solve multi-step coding tasks using tools.
- **Project-Aware Tools (The "Power" Suite):**
  - `grep_search`: Semantic and pattern-based searching across the entire workspace.
  - `read_file` / `write_file`: High-performance file I/O with security guards.
  - `replace_text`: Surgical code edits (automated refactoring).
  - `run_command`: Integrated shell execution for running tests, builds, and linters directly from chat.
  - `list_files`: Recursive workspace discovery.
- **"Auto-Accept Edits" Mode:** A new workflow that allows the agent to apply suggested code changes automatically with real-time UI status and "Always Allow" security policies.
- **Native Diff Integration:** Added a "View Diff" bridge that opens VS Code's native side-by-side editor to review agent-proposed changes.
- **Deep Reasoning Support:**
  - Specialized support for reasoning-focused models (Gemma 4, DeepSeek, etc.).
  - UI support for collapsible "Thought Process" blocks during streaming.
  - Interleaved reasoning and tool-call support for complex multi-turn logic.
- **Advanced Profile Management:** 
  - Complete redesign of the "Add Profile" wizard with intent-based security.
  - Support for multiple, switchable LLM profiles for Chat vs. Inline Completion.
- **Resilience Engine:**
  - Implemented exponential backoff and automatic retries for failed LLM requests.
  - Added a "Continue" button for long-running tasks that hit iteration limits.
- **Persistent Chat History Engine:** A robust, high-performance persistence layer that ensures your conversations are never lost.
  - **Workspace Isolation:** Chat sessions are securely stored and isolated per workspace.
  - **Optimized Storage:** Implemented a session-per-file storage strategy with lazy pruning for near-instant startup.
  - **History Overlay:** A dedicated UI panel to browse, search, and restore previous sessions with single-click loading.
  - **Session Management:** Support for manual session persistence, configurable history limits, and long session titles (up to 100 characters).

### Changed
- **Build System Overhaul:** Switched to **esbuild** for high-speed, multi-target bundling (Extension Host, Chat Webview, and Markdown Renderer).
- **Event-Driven Core:** Introduced a centralized `EventBus` to replace legacy callbacks, decoupling the Agent, UI, and VS Code.
- **Modern Configuration Engine:** Re-engineered the config processor to support layered merging (Default < Global < Workspace) with live UI synchronization.
- **UI Refresh:** Redesigned Chat UI with animated typing indicators and real-time tool execution feedback.

### Fixed
- **State Integrity:** Fixed issues where interleaved streams (reasoning + tool calls) would get out of order.
- **Security:** Implemented defense-in-depth HTML sanitization using DOMPurify and strict CSP enforcement.
- **Performance:** Implemented middle-truncation for large tool results to prevent context window overflows.
- **Cleanliness:** Eliminated all unsafe type assertions (`as any`) to satisfy strict engineering standards.

## [0.0.4] - 2026-01-04

### Added
-   **Interactive Chat Sidebar:** Introduced a dedicated "Suggestio" sidebar view (`SUGGESTIO`) for real-time AI assistance.
    -   **Streaming Responses:** Chat responses now stream token-by-token for immediate feedback.
    -   **Rich Text Support:** Full Markdown rendering with syntax highlighting for code blocks.
    -   **Context Awareness:** The chat now tracks your active editor and respects `.gitignore` / `.suggestioignore` files when building context.
    -   **History Management:** Added conversation history persistence and a "New Chat" command to clear context.
-   **Advanced Anonymization Engine:**
    -   **Entropy-Based Detection:** Implemented Shannon entropy analysis to automatically detect and mask high-randomness strings (like API keys and tokens).
    -   **New Heuristics:** Added detection for file paths, identifiers, and a generic `sensitiveData` configuration object.
    -   **Streaming Deanonymization:** Responses are now deanonymized on the fly as they stream in.
-   **New LLM Providers:**
    -   Added support for **Gemini Flash**.
    -   Added **Ollama Cloud** model configurations.
-   **Developer Experience:**
    -   Added JSON schema validation for `config.json` to provide IntelliSense for configuration settings.
    -   Added a new "Suggestio" logo and branding assets.

### Changed
-   **Testing Infrastructure Overhaul:** Migrated E2E tests from the standard VS Code test runner to **Playwright**, enabling more reliable, headless, and debuggable integration tests.
-   **Architecture Refactor:**
    -   Implemented Dependency Injection (DI) across `ChatResponder`, `ContextBuilder`, and `ChatViewProvider` for better modularity.
    -   Centralized type definitions into `src/types.ts` and shared models.
    -   Moved anonymization logic to the provider level (rather than prompt level) for consistent security across all features.
-   **UI Improvements:**
    -   Replaced native select elements with custom dropdowns for model selection.
    -   Updated the status bar and sidebar titles to reflect the new brand ("SUGGESTIO").

### Fixed
-   **Security:** Prevented sensitive files (e.g., those in `.env` or ignored paths) from being inadvertently sent to LLMs during inline completions.
-   **Chat Rendering:** Fixed issues where newlines and whitespace were not preserved in LLM responses.
-   **Stability:** Fixed Electron app cleanup errors during E2E test runs.

## [0.0.3] - 2025-08-31

### Added
-   New VS Code commands for API key management (`updateApiKey`, `deleteApiKey`), allowing secure updates and deletions without editing config files.
-   Command to edit global configuration (`suggestio.editGlobalConfig`) with automatic config file creation if missing.
-   `SecretManager` abstraction with support for secure key storage and deletion.
-   Comprehensive Jest tests for config processing and API key placeholder handling.
-   New `ConfigProcessor` with support for resolving API keys from environment variables, placeholders, or VS Code secret storage.
-   Dedicated cancellation module for more consistent handling of completion cancellation events.

### Changed
-   **Config & Secret Management Refactor:** Extracted API key logic into `secretManager.ts`, introduced `apiKeyPlaceholder` and `resolvedApiKey` fields, and improved error handling.
-   **Architecture Improvements:**  
    - Moved `Config` interface into its own `types.ts` file for clarity.  
    - Relocated `config.ts` into a dedicated `config/` directory.  
    - Split extension activation logic into `commandRegistration.ts` and `completionRegistration.ts`.  
    - Modularized completion provider into `completionProvider.ts`.  
-   Updated Groq provider model to `llama-3.3-70b-versatile`.
-   Improved testability by adding a Jest mock for the VS Code API.
-   Changed test output directory from `out` → `dist` for consistency.

### Fixed
-   N/A (This release focused on architecture, testing, and new features).

## [0.0.2] - 2025-08-30

### Added
-   Centralized logging system: All extension activity is now logged to a dedicated "Suggestio" output channel in VS Code for easier debugging.
-   New `anonymizer` configuration section in the README with detailed examples and explanations.
-   Project metadata and branding for the VS Code Marketplace.

### Changed
-   **Improved Suggestion Quality:** Increased the context window and added a debounce timer to generate more relevant and stable completions.
-   Reorganized and significantly expanded the README documentation for better clarity and user onboarding.
-   Removed the `dotenv` dependency, simplifying the extension's runtime environment.

### Fixed
-   N/A (This release focused on enhancements and refinements).

## [0.0.1] - 2025-08-26

### Added
- Initial release of **Suggestio** VS Code extension.
- Inline autocomplete using LLMs for multiple languages (JavaScript, TypeScript, Python, Java, C, C++, C#, Go, PHP, Ruby, Rust, HTML, CSS, JSON, Markdown, Shell script, YAML, SQL, and more).
- Works out-of-the-box **without any API key required**.
- Optional configuration for custom LLM providers and API keys.
- Three-level configuration system: Workspace, Global, and Built-in Defaults.
- **Secret management**: automatically prompts for API keys if missing and stores them securely in VS Code Secret Storage.
- Built-in **anonymizer**: masks sensitive values (emails, tokens, file paths, IDs) before sending text to LLMs; deanonymizes responses automatically.
- Example configuration file included.
- Comprehensive README and documentation.

### Changed
- Internal code refactoring for maintainability and performance.
- Optimized prompt construction for multi-language support.

### Fixed
- None (first release).
