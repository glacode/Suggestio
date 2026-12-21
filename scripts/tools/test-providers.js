import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import readline from 'readline';

// --------------------------------------------------------------------------------
//  Constants & Setup
// --------------------------------------------------------------------------------

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '../../');
const CONFIG_PATH = path.join(PROJECT_ROOT, 'config.json');
const HTML_OUTPUT_PATH = path.join(__dirname, 'test-providers.html');

const DELAY_BETWEEN_REQUESTS_MS = 1500;
const REQUEST_TIMEOUT_MS = 180000;
const MAX_RETRIES = 2;
const INITIAL_RETRY_DELAY_MS = 1000;
const EXPECTED_TOOL_NAME = 'list_files';

const readlineInterface = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

// This should match SYSTEM_PROMPTS.AGENT in src/constants/prompts.ts
const EXTENSION_SYSTEM_PROMPT = "You are a code assistant. You can use tools to interact with the workspace. Always use the provided JSON tool-calling schema for function calls. NEVER use XML or custom tags like <function>.\n[Active editor is not a file (e.g., Output tab) and will not be included in context.]";

// --------------------------------------------------------------------------------
//  Utilities
// --------------------------------------------------------------------------------

const askQuestion = (query) => new Promise((resolve) => readlineInterface.question(query, resolve));

function loadConfig() {
    if (!fs.existsSync(CONFIG_PATH)) {
        console.error(`Error: config.json not found at ${CONFIG_PATH}`);
        process.exit(1);
    }
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
}

function checkEnvFile() {
    const DOTENV_PATH = path.join(PROJECT_ROOT, '.env');
    if (!fs.existsSync(DOTENV_PATH)) {
        console.warn("[!] Warning: .env file not found. Ensure you pass environment variables manually.");
    } else {
        console.log("[i] .env file detected and loaded via Node's --env-file.");
    }
}

// --------------------------------------------------------------------------------
//  Security & API Key Resolution
// --------------------------------------------------------------------------------

function getRequiredApiKeyIdentifier(profile) {
    if (profile.isApiKeyRequired === false) {
        return null;
    }
    return profile.apiKeyIdentifier || null;
}

function extractApiKeyIdentifiers(profiles) {
    const apiKeyIdentifiers = new Set();
    for (const profile of Object.values(profiles)) {
        const requiredIdentifier = getRequiredApiKeyIdentifier(profile);
        if (requiredIdentifier) {
            apiKeyIdentifiers.add(requiredIdentifier);
        }
    }
    return apiKeyIdentifiers;
}

function createApiKeyValueSnapshotByIdentifier(apiKeyIdentifiers) {
    const apiKeySnapshot = new Map();
    for (const identifier of apiKeyIdentifiers) {
        apiKeySnapshot.set(identifier, process.env[identifier] || null);
    }
    return apiKeySnapshot;
}

/**
 * Resolves the API key for a specific profile from the startup snapshot.
 * Only the identifier explicitly named in apiKeyIdentifier is used.
 */
function resolveApiKeyForProfile(profile, apiKeySnapshot) {
    const identifier = getRequiredApiKeyIdentifier(profile);
    if (!identifier) {
        return 'unused';
    }

    return apiKeySnapshot.get(identifier) ?? null;
}

// --------------------------------------------------------------------------------
//  Testing Logic (SRP Functions)
// --------------------------------------------------------------------------------

function createTestPayload(model, isHeavy) {
    const messages = isHeavy ? [
        { role: 'system', content: EXTENSION_SYSTEM_PROMPT },
        { role: 'user', content: 'I am working on a TypeScript project. I need to see the file structure.' },
        { role: 'assistant', content: 'I can help you with that. I will list the files in your project root.' },
        { role: 'user', content: 'Great, please write the complete tree of all the files in the current WORKSPACE ROOT DIRECTORY and in all the subfolders RECURSIVELY don\'t list the content of hidden subfolders' }
    ] : [
        { role: 'user', content: 'What files are in the root directory? Please use a tool if available.' }
    ];

    return {
        model: model,
        messages: messages,
        tools: [
            {
                type: 'function',
                function: {
                    name: EXPECTED_TOOL_NAME,
                    description: 'List files in the workspace directory.',
                    parameters: {
                        type: 'object',
                        properties: {
                            directory: {
                                type: 'string',
                                description: 'The directory to list files from (relative to workspace root). Defaults to root if not provided.'
                            }
                        }
                    }
                }
            }
        ],
        tool_choice: 'auto'
    };
}

function createRequestHeaders(apiKey) {
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey && apiKey !== 'unused') {
        headers['Authorization'] = `Bearer ${apiKey}`;
    }
    return headers;
}

class RequestTimeoutError extends Error {
    constructor(timeoutMs) {
        super(`Request timed out after ${timeoutMs / 1000}s - no response`);
        this.name = 'RequestTimeoutError';
    }
}

/**
 * Performs the full HTTP exchange (request + JSON body read) under a hard
 * deadline. The abort signal covers both phases: a hung connection and a
 * hung body read are both killed after REQUEST_TIMEOUT_MS.
 */
async function fetchJsonWithTimeout(endpoint, options) {
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), REQUEST_TIMEOUT_MS);
    try {
        const response = await fetch(endpoint, { ...options, signal: abortController.signal });
        const data = await response.json();
        return { response, data };
    } catch (error) {
        if (abortController.signal.aborted) {
            throw new RequestTimeoutError(REQUEST_TIMEOUT_MS);
        }
        throw error;
    } finally {
        clearTimeout(timeoutId);
    }
}

function isTransientHttpStatus(status) {
    return status === 429 || (status >= 500 && status <= 599);
}

function isRetryableRequestError(error) {
    return !(error instanceof RequestTimeoutError);
}

function getRetryDelayMs(retryIndex) {
    return INITIAL_RETRY_DELAY_MS * Math.pow(2, retryIndex);
}

function getErrorMessage(error) {
    return error instanceof Error ? error.message : String(error);
}

function waitForRetry(delayMs) {
    return new Promise(resolve => setTimeout(resolve, delayMs));
}

function logRetry(retryNumber, delayMs, reason) {
    console.log(`    [~] Retrying in ${delayMs / 1000}s (retry ${retryNumber}/${MAX_RETRIES}) after ${reason}`);
}

function collectTokenHeaders(response) {
    const tokenHeaders = {};
    for (const [key, value] of response.headers.entries()) {
        const k = key.toLowerCase();
        if (k.includes('ratelimit') || k.includes('token') || k.includes('usage')) {
            tokenHeaders[k] = value;
        }
    }
    return tokenHeaders;
}

async function performHttpRequestOnce(endpoint, payload, apiKey) {
    const { response, data } = await fetchJsonWithTimeout(endpoint, {
        method: 'POST',
        headers: createRequestHeaders(apiKey),
        body: JSON.stringify(payload)
    });
    return {
        ok: response.ok,
        status: response.status,
        data,
        tokenHeaders: collectTokenHeaders(response)
    };
}

async function performHttpRequest(endpoint, payload, apiKey) {
    for (let retryIndex = 0; retryIndex <= MAX_RETRIES; retryIndex++) {
        try {
            const httpResult = await performHttpRequestOnce(endpoint, payload, apiKey);
            if (retryIndex < MAX_RETRIES && isTransientHttpStatus(httpResult.status)) {
                const delayMs = getRetryDelayMs(retryIndex);
                logRetry(retryIndex + 1, delayMs, `HTTP ${httpResult.status}`);
                await waitForRetry(delayMs);
                continue;
            }
            return httpResult;
        } catch (error) {
            if (retryIndex >= MAX_RETRIES || !isRetryableRequestError(error)) {
                throw error;
            }
            const delayMs = getRetryDelayMs(retryIndex);
            logRetry(retryIndex + 1, delayMs, getErrorMessage(error));
            await waitForRetry(delayMs);
        }
    }
}

function validateToolCallArguments(rawArguments) {
    if (typeof rawArguments !== 'string') {
        return 'arguments must be a JSON string';
    }

    let parsedArguments;
    try {
        parsedArguments = JSON.parse(rawArguments);
    } catch (error) {
        return `invalid JSON (${error.message})`;
    }

    const isJsonObject = parsedArguments !== null
        && typeof parsedArguments === 'object'
        && !Array.isArray(parsedArguments);
    return isJsonObject ? null : 'arguments must parse to a JSON object';
}

function validateToolCall(toolCall, toolCallIndex) {
    const functionName = toolCall?.function?.name;
    if (functionName !== EXPECTED_TOOL_NAME) {
        return `Tool call ${toolCallIndex} returned unexpected function '${functionName}' (expected '${EXPECTED_TOOL_NAME}')`;
    }

    const argumentValidationError = validateToolCallArguments(toolCall.function.arguments);
    if (argumentValidationError) {
        return `Tool call ${toolCallIndex} (${EXPECTED_TOOL_NAME}) has invalid arguments: ${argumentValidationError}`;
    }

    return null;
}

function validateToolCalls(toolCalls) {
    if (toolCalls === undefined || toolCalls === null) {
        return null;
    }
    if (!Array.isArray(toolCalls)) {
        return 'tool_calls must be an array';
    }

    for (let index = 0; index < toolCalls.length; index++) {
        const validationError = validateToolCall(toolCalls[index], index + 1);
        if (validationError) {
            return validationError;
        }
    }

    return null;
}

function analyzeResponse(name, httpResult) {
    const { ok, status: httpStatus, data, tokenHeaders } = httpResult;

    const KNOWN_ROOT_KEYS = ['id', 'object', 'created', 'model', 'choices', 'usage', 'system_fingerprint'];
    const KNOWN_CHOICE_KEYS = ['index', 'message', 'logprobs', 'finish_reason'];
    const KNOWN_MESSAGE_KEYS = ['role', 'content', 'tool_calls', 'function_call'];

    const extraFields = [];
    Object.keys(data).forEach(k => { if (!KNOWN_ROOT_KEYS.includes(k)) { extraFields.push(`root.${k}`); } });

    const choice = data.choices?.[0];
    if (choice) {
        Object.keys(choice).forEach(k => { if (!KNOWN_CHOICE_KEYS.includes(k)) { extraFields.push(`choice.${k}`); } });
        if (choice.message) {
            Object.keys(choice.message).forEach(k => {
                if (!KNOWN_MESSAGE_KEYS.includes(k)) { extraFields.push(`message.${k}`); }
            });
        }
    }

    if (!ok) {
        return {
            name,
            httpStatus,
            status: 'fail',
            error: data.error || data,
            features: { reasoning: false, tokenHeaders: Object.keys(tokenHeaders).length > 0 },
            tokenHeaders,
            extraFields
        };
    }

    const toolCalls = choice?.message?.tool_calls;
    const hasReasoning = !!(choice?.message?.reasoning_content || choice?.message?.reasoning);

    const features = {
        reasoning: hasReasoning,
        tokenHeaders: Object.keys(tokenHeaders).length > 0
    };

    const toolCallValidationError = validateToolCalls(toolCalls);
    if (toolCallValidationError) {
        return { name, httpStatus, status: 'fail', error: toolCallValidationError, features, tokenHeaders, extraFields };
    }

    const hasValidToolCalls = Array.isArray(toolCalls) && toolCalls.length > 0;
    if (hasValidToolCalls) {
        return { name, httpStatus, status: 'success', detail: 'Tool Call Generated', features, tokenHeaders, extraFields };
    } else {
        return { name, httpStatus, status: 'text-only', detail: choice?.message?.content?.substring(0, 50).replace(/\n/g, ' ') + '...', features, tokenHeaders, extraFields };
    }
}

async function testProfile(name, profile, isHeavy, apiKeySnapshot) {
    const apiKey = resolveApiKeyForProfile(profile, apiKeySnapshot);
    if (apiKey === null) {
        return { 
            name, 
            status: 'skipped', 
            reason: `Missing ENV: ${profile.apiKeyIdentifier}`,
            model: profile.model,
            supportsTools: profile.supportsTools !== false,
            excludeFromChat: !!profile.excludeFromChat
        };
    }

    console.log(`[*] Testing profile: ${name} (${profile.model})${isHeavy ? ' [HEAVY MODE]' : ''}...`);

    const payload = createTestPayload(profile.model, isHeavy);

    try {
        const httpResult = await performHttpRequest(profile.endpoint, payload, apiKey);
        const analysis = analyzeResponse(name, httpResult);
        analysis.model = profile.model;
        analysis.supportsTools = profile.supportsTools !== false;
        analysis.excludeFromChat = !!profile.excludeFromChat;
        return analysis;
    } catch (error) {
        return { 
            name, 
            status: 'error', 
            error: error.message, 
            model: profile.model,
            supportsTools: profile.supportsTools !== false,
            excludeFromChat: !!profile.excludeFromChat
        };
    }
}

// --------------------------------------------------------------------------------
//  CLI UI Functions
// --------------------------------------------------------------------------------

function displayHeader(isHeavy) {
    console.log("\n=== Suggestio Profile Tester ===");
    console.log("--------------------------------------------------");
    if (isHeavy) {
        console.log("[!] HEAVY MODE: ON (Simulating complexity)");
    } else {
        console.log("[i] HEAVY MODE: OFF");
    }
    console.log("--------------------------------------------------");
}

function displayCandidates(candidates) {
    console.log("Detected profiles in config.json:\n");
    candidates.forEach(c => {
        const keyStatus = c.hasKey ? "[KEY OK]" : "[NO KEY ]";
        console.log(`${c.index.toString().padStart(2)}. ${keyStatus} ${c.name.padEnd(25)} (${c.model})`);
    });

    console.log("\nOptions:");
    console.log("- Enter numbers separated by commas (e.g., 1,4,5)");
    console.log("- Enter 'all' to test all bundled profiles");
    console.log("- Press Enter to cancel");
}

function formatHttpStatusSuffix(result) {
    return result.httpStatus ? ` (HTTP ${result.httpStatus})` : '';
}

function logResult(res) {
    if (res.status === 'success' || res.status === 'text-only') {
        const statusLabel = res.status === 'success' ? '[+]' : '[-]';
        console.log(`${statusLabel} ${res.name}: ${res.detail}`);
    } else if (res.status === 'fail' || res.status === 'error') {
        console.log(`[!] ${res.name}: Failed${formatHttpStatusSuffix(res)}`);
        if (res.error) {
            console.log(`    Error: ${typeof res.error === 'string' ? res.error : JSON.stringify(res.error)}`);
        }
    } else {
        console.log(`[-] ${res.name}: ${res.status} (${res.reason || res.detail})`);
    }

    if (res.features?.reasoning) { console.log(`    [R] Reasoning detected!`); }
    if (res.extraFields?.length > 0) {
        console.log(`    [E] Extra fields: ${res.extraFields.join(', ')}`);
    }
}

// --------------------------------------------------------------------------------
//  HTML Generation (Dedicated Section)
// --------------------------------------------------------------------------------

function getRecommendation(res) {
    if (res.status === 'skipped') { return { text: 'SKIPPED', class: 'warn' }; }
    if (res.status === 'error' || res.status === 'fail') { return { text: 'REMOVE ENTIRELY', class: 'critical' }; }
    if (res.status === 'text-only') { return { text: 'NO TOOL CALL — REVIEW', class: 'warn' }; }
    if (res.status === 'success') { return { text: 'KEEP', class: 'success' }; }
    return { text: 'UNKNOWN', class: '' };
}

function sortResultsAlphabetically(results) {
    return [...results].sort((left, right) =>
        left.name.localeCompare(right.name, undefined, { sensitivity: 'base' })
    );
}

function generateHtmlReport(results, isHeavy) {
    const timestamp = new Date().toLocaleString();
    const probeMode = isHeavy ? 'HEAVY' : 'LIGHT';

    const rows = sortResultsAlphabetically(results).map(r => {
        const rec = getRecommendation(r);
        const detail = r.detail || (r.error ? (typeof r.error === 'string' ? r.error : JSON.stringify(r.error)) : (r.reason || '-'));
        const extra = r.extraFields?.length > 0 ? r.extraFields.join(', ') : '-';

        return `
            <tr>
                <td>${r.name}</td>
                <td>${r.model}</td>
                <td class="small-col">${r.supportsTools ? '✅' : '❌'}</td>
                <td class="small-col">${r.excludeFromChat ? '🚫' : '✅'}</td>
                <td class="${r.status}">${r.status.toUpperCase()}${formatHttpStatusSuffix(r)}</td>
                <td>${r.features?.reasoning ? '✅' : '❌'}</td>
                <td class="detail">${detail}</td>
                <td class="extra">${extra}</td>
                <td class="rec ${rec.class}">${rec.text}</td>
            </tr>
        `;
    }).join('');

    const html = `
<!DOCTYPE html>
<html>
<head>
    <title>Suggestio - LLM Test Results</title>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; color: #333; max-width: 1400px; margin: 0 auto; padding: 10px; background-color: #f4f7f6; }
        h1 { color: #2c3e50; border-bottom: 2px solid #3498db; padding-bottom: 10px; font-size: 1.5em; }
        .timestamp { font-size: 0.8em; color: #7f8c8d; margin-bottom: 15px; }
        .table-wrapper { width: 100%; overflow-x: auto; background: white; box-shadow: 0 2px 5px rgba(0,0,0,0.1); border-radius: 8px; }
        table { width: 100%; border-collapse: collapse; min-width: 1000px; table-layout: fixed; }
        th, td { padding: 10px 12px; text-align: left; border-bottom: 1px solid #eee; font-size: 0.9em; word-wrap: break-word; vertical-align: top; }
        th { background-color: #3498db; color: white; text-transform: uppercase; font-size: 0.75em; letter-spacing: 1px; position: sticky; top: 0; }
        tr:hover { background-color: #f9f9f9; }
        
        /* Column Widths */
        th:nth-child(1), td:nth-child(1) { width: 12%; } /* Profile */
        th:nth-child(2), td:nth-child(2) { width: 12%; } /* Model */
        th:nth-child(3), td:nth-child(3) { width: 5%; text-align: center; } /* Tools Config */
        th:nth-child(4), td:nth-child(4) { width: 5%; text-align: center; } /* Exclude Chat */
        th:nth-child(5), td:nth-child(5) { width: 8%; } /* Status */
        th:nth-child(6), td:nth-child(6) { width: 7%; text-align: center; } /* Reasoning */
        th:nth-child(7), td:nth-child(7) { width: 25%; } /* Detail */
        th:nth-child(8), td:nth-child(8) { width: 13%; } /* Extra */
        th:nth-child(9), td:nth-child(9) { width: 13%; } /* Recommendation */

        .success { color: #27ae60; font-weight: bold; }
        .text-only { color: #2980b9; font-weight: bold; }
        .fail, .error { color: #c0392b; font-weight: bold; }
        .skipped { color: #7f8c8d; font-weight: bold; }
        .small-col { text-align: center; }
        .detail, .extra { font-family: monospace; font-size: 0.8em; white-space: pre-wrap; }
        .rec { font-weight: bold; padding: 4px 6px; border-radius: 4px; text-align: center; font-size: 0.8em; }
        .rec.success { background-color: #eafaf1; color: #27ae60; }
        .rec.warn { background-color: #fef9e7; color: #f39c12; }
        .rec.critical { background-color: #fdedec; color: #e74c3c; }

        @media screen and (max-width: 768px) {
            body { padding: 5px; }
            h1 { font-size: 1.2em; }
        }
    </style>
</head>
<body>
    <h1>LLM Provider Test Results</h1>
    <div class="timestamp">Probe mode: ${probeMode} | Generated on: ${timestamp}</div>
    <div class="table-wrapper">
        <table>
            <thead>
                <tr>
                    <th>Profile</th>
                    <th>Model</th>
                    <th title="supportsTools config">Tools</th>
                    <th title="excludeFromChat config">Chat</th>
                    <th>Status</th>
                    <th title="Chain of Thought / Reasoning">Thought</th>
                    <th>Detail / Error</th>
                    <th>Extra Fields</th>
                    <th>Recommendation</th>
                </tr>
            </thead>
            <tbody>
                ${rows}
            </tbody>
        </table>
    </div>
</body>
</html>
    `;

    fs.writeFileSync(HTML_OUTPUT_PATH, html);
    console.log(`\n[+] HTML report generated at: ${HTML_OUTPUT_PATH}`);
}

// --------------------------------------------------------------------------------
//  Main Orchestration
// --------------------------------------------------------------------------------

function parseCliOptions(argv) {
    return {
        isHeavy: argv.includes('--heavy')
    };
}

function loadProfilesWithApiKeySnapshot() {
    const config = loadConfig();
    const profiles = config.profiles || {};
    const apiKeyIdentifiers = extractApiKeyIdentifiers(profiles);
    const apiKeySnapshot = createApiKeyValueSnapshotByIdentifier(apiKeyIdentifiers);
    const loadedApiKeyCount = [...apiKeySnapshot.values()].filter(value => value !== null).length;
    console.log(`[i] API key snapshot complete (${loadedApiKeyCount}/${apiKeySnapshot.size} values); you can now empty .env.`);
    return { profiles, apiKeySnapshot };
}

function buildProfileCandidates(profiles, apiKeySnapshot) {
    return Object.keys(profiles).map((name, index) => {
        const profile = profiles[name];
        const apiKey = resolveApiKeyForProfile(profile, apiKeySnapshot);
        return {
            index: index + 1,
            name,
            model: profile.model,
            hasKey: apiKey !== null,
            apiKeyIdentifier: profile.apiKeyIdentifier || (profile.isApiKeyRequired === false ? 'None' : 'Default')
        };
    });
}

async function selectProfileCandidates(candidates) {
    const answer = await askQuestion("\nWhich profiles to test? ");
    if (answer.toLowerCase() === 'all') {
        return candidates;
    }
    if (!answer.trim()) {
        return [];
    }

    const selectedIndices = answer
        .split(',')
        .map(value => parseInt(value.trim()))
        .filter(index => !isNaN(index));

    return candidates.filter(candidate => selectedIndices.includes(candidate.index));
}

async function runProfileProbes(profilesToTest, profiles, isHeavy, apiKeySnapshot) {
    console.log(`\n=== Starting Probe (${profilesToTest.length} profiles) ===\n`);

    const results = [];
    for (let i = 0; i < profilesToTest.length; i++) {
        const candidate = profilesToTest[i];
        const result = await testProfile(candidate.name, profiles[candidate.name], isHeavy, apiKeySnapshot);
        results.push(result);
        logResult(result);

        if (i < profilesToTest.length - 1 && result.status !== 'skipped') {
            await new Promise(resolve => setTimeout(resolve, DELAY_BETWEEN_REQUESTS_MS));
        }
    }

    return results;
}

function displayFinalSummary(results) {
    console.log("\n=== Final Summary ===");
    console.table(results.map(result => ({
        Profile: result.name,
        Status: `${result.status}${formatHttpStatusSuffix(result)}`,
        Reasoning: result.features?.reasoning ? '✅' : '❌',
        Detail: result.detail || (typeof result.error === 'string' ? result.error : JSON.stringify(result.error)) || result.reason
    })));
}

async function main() {
    try {
        const { isHeavy } = parseCliOptions(process.argv);
        checkEnvFile();
        const { profiles, apiKeySnapshot } = loadProfilesWithApiKeySnapshot();

        displayHeader(isHeavy);

        const candidates = buildProfileCandidates(profiles, apiKeySnapshot);
        displayCandidates(candidates);

        const profilesToTest = await selectProfileCandidates(candidates);
        if (profilesToTest.length === 0) {
            console.log("No profiles selected. Exiting.");
            return;
        }

        const results = await runProfileProbes(profilesToTest, profiles, isHeavy, apiKeySnapshot);
        displayFinalSummary(results);
        generateHtmlReport(results, isHeavy);
    } finally {
        readlineInterface.close();
    }
}

main().catch(err => {
    console.error("Fatal Error:", err);
    process.exit(1);
});
