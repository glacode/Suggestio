export const AGENT_MESSAGES = {
    ERROR_NO_WORKSPACE: 'Error: No workspace open.',
    ERROR_ABSOLUTE_PATH_NOT_SUPPORTED: 'Error: Paths must be relative to the workspace root (e.g. "src/index.ts"). Absolute paths are not supported.',
    ERROR_PATH_OUTSIDE_WORKSPACE: 'Error: Access denied. Path must be within the workspace.',
    ERROR_PATH_IGNORED: (path: string) => `Error: Access denied. The path '${path}' is ignored for security reasons.`,
    ERROR_TOOL_NOT_FOUND: (name: string) => `Error: Tool ${name} not found.`,
    ERROR_TOOL_FAILED: 'Error: Tool failed',
    ERROR_TOOL_EXECUTION: (msg: string) => `Error: ${msg}`,
    REQUERYING_LLM: 'Re-querying LLM with tool results...',
} as const;

export const CHAT_MESSAGES = {
    MAX_ITERATIONS_REACHED: (max: number) => `⚠️ **Max iterations reached (${max}).** The agent stopped to prevent infinite loops. Please refine your prompt or increase the limit in settings.`,
    ERROR_PROCESSING_REQUEST: (error: any) => `Sorry, there was an error processing your request: ${error}`,
} as const;

export const PROVIDER_MESSAGES = {
    NOT_FOUND: (name: string) => `Profile "${name}" not found in configuration`,
    MISSING_ENDPOINT: (name: string) => `Profile "${name}" missing endpoint`,
    UNKNOWN_TYPE: (type: string) => `Unknown profile type: ${type}`,
} as const;

export const AGENT_LOGS = {
    ITERATION_START: (iteration: number, max: number) => `Agent iteration ${iteration}/${max} starting...`,
    RESPONSE_RECEIVED: 'LLM response received.',
    TEXT_RESPONSE_RECEIVED: (length: number) => `LLM returned a text response (${length} chars).`,
    TOOL_CALLS_RECEIVED: (count: number) => `LLM returned ${count} tool calls.`,
    NO_RESPONSE_RECEIVED: 'LLM returned no response.',
    AGENT_FINISHED: 'Agent finished execution.',
    MAX_ITERATIONS_REACHED: (max: number) => `Agent reached max iterations (${max}).`,
    ASSISTANT_TOOL_CALLS: (count: number) => `Assistant requested ${count} tool calls.`,
    EXECUTING_TOOL: (name: string) => `Executing tool: ${name}`,
    TOOL_NOT_FOUND: (name: string) => `Tool not found: ${name}`,
    TOOL_ERROR: (error: string) => `Error executing tool: ${error}`,
    TOOL_RESULT_RECORDED: (id: string) => `Recorded result for tool call ${id}.`,
    REQUERYING_LLM: 'Re-querying LLM with tool results...',
    CANCEL_REQUEST: 'Cancelling LLM request...',
    REQUEST_CANCELLED: 'Request was cancelled by user.',
} as const;

export const EXTENSION_MESSAGES = {
    ACTIVATED: 'Suggestio Activated!',
} as const;

export const EXTENSION_LOGS = {
    ACTIVATE: 'Suggestio: Activate',
    ANONYMIZED: (original: string, placeholder: string, type: string) => `[Anonymizer] Anonymized '${original}' to '${placeholder}' (Reason: ${type})`,
    ANONYMIZER_INITIALIZED: (enabled: boolean, words: number, entropy: number | string, minLength: number | string) => 
        `[Anonymizer] Initialized: ${enabled ? 'Enabled' : 'Disabled'}, Words: ${words}, Entropy: ${entropy}, MinLength: ${minLength}`,
    DIRECTORY_READ_ERROR: (path: string, error: any) => `Error reading directory ${path}: ${error}`,
} as const;

export const CONFIG_MESSAGES = {
    FILE_NOT_FOUND: (path: string) => `File not found or unreadable: ${path}`,
    LOAD_FAILED: (error: any) => `Failed to load config.json: ${error}`,
    ENTER_NEW_API_KEY: (apiKeyIdentifier: string) => `Enter new API key for ${apiKeyIdentifier}`,
    /**
     * UI input box placeholder text (e.g. "Your OPENROUTER_API_KEY API key here...").
     * The name reflects the VS Code input box "placeholder" property, not the old
     * config.json placeholder concept. The parameter is the API key identifier.
     */
    API_KEY_PLACEHOLDER: (apiKeyIdentifier: string) => `Your ${apiKeyIdentifier} API key here...`,
    API_KEY_UPDATED: (apiKeyIdentifier: string) => `API key for ${apiKeyIdentifier} updated.`,
    API_KEY_REQUIRED: (apiKeyIdentifier: string) => `API key for ${apiKeyIdentifier} is required for this feature to work.`,
    ENTER_API_KEY: (apiKeyIdentifier: string) => `Enter your ${apiKeyIdentifier} API Key`,
    SELECT_API_KEY_TO_UPDATE: 'Select an API key to update',
    SELECT_API_KEY_TO_DELETE: 'Select an API key to delete',
    API_KEY_DELETED: (apiKeyIdentifier: string) => `API key value for ${apiKeyIdentifier} deleted.`,
    WAITING_FOR_API_KEY: (apiKeyIdentifier: string) => `Please enter the API key for "${apiKeyIdentifier}" in the VS Code input box at the top-center of the window...`,
} as const;

export const CONFIG_LOGS = {
    CONFIGURATION_CHANGED: (level: string, iterations: number, anonymizer: boolean, inline: boolean) => 
        `Configuration changed. Log level: ${level}, Max iterations: ${iterations}, Anonymizer: ${anonymizer ? 'Enabled' : 'Disabled'}, Inline Completion: ${inline ? 'Enabled' : 'Disabled'}`,
    CHAT_PROFILE_CHANGED: (profileId: string) => `chatProfileChanged event received for profile: ${profileId}`,
    COMPLETION_PROFILE_CHANGED: (profileId: string) => `completionProfileChanged event received for profile: ${profileId}`,
    INLINE_COMPLETION_TOGGLED: (enabled: boolean) => `inlineCompletionToggled event received: ${enabled}`,
    CONFIG_UPDATED_INLINE: (enabled: boolean) => `config updated. enableInlineCompletion: ${enabled}`,
    CONFIG_UPDATED_ACTIVE_CHAT_PROFILE: (profileId: string) => `config updated. activeChatProfile: ${profileId}`,
    CONFIG_UPDATED_ACTIVE_COMPLETION_PROFILE: (profileId: string) => `config updated. activeCompletionProfile: ${profileId}`,
} as const;

export const COMPLETION_LOGS = {
    USING_PROVIDER: (provider: string) => `Using provider: ${provider}`,
    PROMPT: (prompt: string) => `Prompt: ${prompt}`,
    RETURNING_COMPLETION: '✅ Suggestio: Returning completion to VS Code',
    FETCHING_ERROR: (error: any) => `Error fetching completion: ${error}`,
    DOCUMENT_IGNORED: (path: string) => `Document ${path} is ignored. Skipping inline completion.`,
    CANCELLED: (stage: string) => `❌ Suggestio: Request cancelled ${stage} LLM call`,
    MISSING_API_KEY: (profile: string) => `Inline completion is enabled, but API key for profile "${profile}" is missing. Requests will be skipped.`,
} as const;

export const LLM_MESSAGES = {
    GEMINI_ERROR: (status: number, text: string) => `Gemini API error: ${status} - ${text}`,
    OPENAI_ERROR: (status: number, text: string) => `OpenAI API error: ${status} - ${text}`,
    OPENAI_GENERIC_ERROR: (msg: string) => `OpenAI API error: ${msg}`,
    RESPONSE_BODY_NULL: 'Response body is null',
    PARSE_JSON_FAILED: (status: number, text: string) => `Failed to parse response as JSON: ${status} ${text}`,
    MALFORMED_RESPONSE: (msg: string) => `Malformed OpenAI API response: ${msg}`,
    MISSING_CHOICES: "Unexpected OpenAI API response: Missing 'choices' field.",
    PARSE_CHUNK_ERROR: (chunk: string) => `Error parsing chunk: ${chunk}`,
} as const;

export const LLM_LOGS = {
    RECEIVING_STREAM: 'Receiving streaming response...',
    STREAM_CHUNK_RECEIVED: (size: number) => `Received chunk of size ${size}.`,
    STREAM_DATA_RECEIVED: (data: string) => `Stream data: ${data}`,
    STREAM_FINISHED: 'Stream finished.',
    STREAM_DONE: '[DONE] received.',
    STREAM_FINISH_REASON: (reason: string) => `Stream finish reason: ${reason}`,
    RESPONSE_RECEIVED: (data: any) => `Response: ${JSON.stringify(data, null, 2)}`,
} as const;

