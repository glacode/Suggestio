// This test file uses `describe` to group related tests and `it` for individual test cases.
// It's designed to test the `ChatWebviewViewProvider` without actually using a full VS Code environment.
// Instead, it uses "mocks" (fake versions) of VS Code API parts and other dependencies.

import { describe, it, expect, jest } from '@jest/globals';
// Import necessary types from the chat module. These define the shapes of objects
// like URIs, VS Code API, profiles, webviews, and messages.
import type {
  IUriLike, // A type representing a URI (Uniform Resource Identifier), similar to a file path.
  ILlmProviderAccessor, // A type for accessing language model (LLM) profiles.
  MessageFromTheExtensionToTheWebview, // A type for messages sent *to* the webview (e.g., AI responses).
  IPrompt,
  IChatMessage,
  IStoredChatMessage
} from '../../src/types.js';
import { SYSTEM_PROMPTS } from '../../src/constants/prompts.js';
import { WEBVIEW_COMMANDS, EXTENSION_COMMANDS, EXTENSION_EVENTS, MESSAGE_SENDERS } from '../../src/constants/protocol.js';
// Import the actual ChatWebviewViewProvider class that we are testing.
import { ChatWebviewViewProvider } from '../../src/chat/chatWebviewViewProvider.js';
import { ProfileMetadataProvider } from '../../src/chat/profileMetadataProvider.js';
import { ChatWebviewEventBridge } from '../../src/chat/chatWebviewEventBridge.js';
import { ChatCommandHandler } from '../../src/chat/chatCommandHandler.js';
import { AgentCommandHandler } from '../../src/chat/commandHandlers/agentCommandHandler.js';
import { ProfileCommandHandler } from '../../src/chat/commandHandlers/profileCommandHandler.js';
import { HistoryCommandHandler } from '../../src/chat/commandHandlers/historyCommandHandler.js';
import { ToolCommandHandler } from '../../src/chat/commandHandlers/toolCommandHandler.js';
import { ChatWebviewViewManager } from '../../src/chat/chatWebviewViewManager.js';
import { EventBus } from '../../src/utils/eventBus.js';
import {
  createMockVscodeApi,
  createMockWebview,
  createMockWebviewView,
  createMockPersistentHistoryManager,
  createMockUri,
  createMockFileContentReader,
  createMockDiffManager,
  createDefaultConfig,
  createMockConfigContainer,
  createMockSecretManager,
  createMockHttpClient,
  createMockToolUiProvider,
  createMockConfigProvider,
  createMockExtensionContextMinimal,
  createMockEventLogger,
  createMockChatAgent,
  createMockPromptContextBuilder,
} from '../testUtils.js';
import { CONFIG_DEFAULTS } from '../../src/constants/config.js';
import { configProcessor } from '../../src/config/configProcessor.js';

// `describe` is used to group tests. Here, we're testing the `ChatWebviewViewProvider`.
// The description "integration, no vscode mocks" indicates that while we're using
// fakes for dependencies, we're testing how components integrate, and we're *not*
// using a full-blown VS Code mock framework, but rather simple hand-rolled fakes.
describe('ChatWebviewViewProvider (integration, no vscode mocks)', () => {

  const createMocks = () => {
    const config = createDefaultConfig();
    const configProvider = createMockConfigProvider();
    const secretManager = createMockSecretManager();
    const httpClient = createMockHttpClient();
    const toolUiProvider = createMockToolUiProvider();
    return { configContainer: createMockConfigContainer(config), configProvider, secretManager, httpClient, toolUiProvider };
  };

  const createTestProvider = (
    deps: ReturnType<typeof createMocks> & {
      eventBus: EventBus,
      vscodeApi: any,
      chatHistoryManager: any,
      chatAgent?: any,
      promptContextBuilder?: any,
      profileAccessor?: ILlmProviderAccessor,
      getChatWebviewContent?: any,
      fileReader?: any,
      diffManager?: any
    }
  ) => {
    const profileMetadataProvider = new ProfileMetadataProvider(deps.profileAccessor || { getChatProfiles: () => [], getActiveChatProfile: () => '' }, deps.configContainer, deps.secretManager);
    const viewManager = new ChatWebviewViewManager(
        createMockExtensionContextMinimal(),
        profileMetadataProvider,
        deps.getChatWebviewContent || (() => ''),
        deps.vscodeApi,
        deps.fileReader || createMockFileContentReader(),
        deps.configContainer,
        deps.chatHistoryManager
    );
    const eventBridge = new ChatWebviewEventBridge(deps.eventBus, deps.toolUiProvider);

    // Construct specialized handlers
    let abortController: AbortController | undefined;
    const logger = createMockEventLogger();
    const agentHandler = new AgentCommandHandler({
      chatAgent: deps.chatAgent || { run: async () => { } },
      chatHistoryManager: deps.chatHistoryManager,
      promptContextBuilder: deps.promptContextBuilder || { buildPromptContext: async () => '' },
      configContainer: deps.configContainer,
      eventBridge,
      eventBus: deps.eventBus,
      secretManager: deps.secretManager,
      httpClient: deps.httpClient,
      setAbortController: (ac) => { abortController = ac; },
      getAbortController: () => abortController,
      logger
    });

    // Add ProfileCommandHandler for profile-related commands
    const profileHandler = new ProfileCommandHandler({
      configProvider: deps.configProvider,
      secretManager: deps.secretManager,
      httpClient: deps.httpClient,
      configContainer: deps.configContainer,
      eventBus: deps.eventBus
    });

    const historyHandler = new HistoryCommandHandler({
      chatHistoryManager: deps.chatHistoryManager,
      toolUiProvider: deps.toolUiProvider
    });

    const toolHandler = new ToolCommandHandler({
      diffManager: deps.diffManager || createMockDiffManager(),
      eventBridge,
      vscodeApi: deps.vscodeApi,
      eventBus: deps.eventBus
    });

    const commandHandler = new ChatCommandHandler({
      handlers: [agentHandler, profileHandler, historyHandler, toolHandler],
      eventBus: deps.eventBus,
      getAbortController: () => abortController
    });

    return new ChatWebviewViewProvider({
      extensionContext: createMockExtensionContextMinimal({ extensionUri: createMockUri('/ext'), globalStorageUri: createMockUri('/storage') }),
      eventBridge,
      commandHandler,
      viewManager,
      eventBus: deps.eventBus
    });
  };

  const findProfileMetadataUpdate = (messages: MessageFromTheExtensionToTheWebview[]) =>
    messages.find(
      (message): message is Extract<MessageFromTheExtensionToTheWebview, { type: typeof EXTENSION_EVENTS.UPDATE_PROFILE_METADATA }> =>
        'type' in message && message.type === EXTENSION_EVENTS.UPDATE_PROFILE_METADATA
    );

  // `it` defines a single test case. This one checks if the webview is set up correctly,
  // receives its HTML content, and can handle messages to get AI responses (tokens and completion).
  it('sets up webview, sets html and handles messages (tokens + completion)', async () => {
    // `extensionUri` represents the base path of our extension.
    const extensionUri = createMockUri('/ext');

    const eventBus = new EventBus();

    // `vscodeApi` is a fake (mock) version of the VS Code API.
    // We only implement the parts that `ChatWebviewViewProvider` needs,
    // specifically `Uri.joinPath` which is used to construct paths for webview resources.
    const vscodeApi = createMockVscodeApi((base: IUriLike, ...paths: string[]) => 
        createMockUri(base.toString() + '/' + paths.join('/'))
    );

    const fileReader = createMockFileContentReader();

    // `profileAccessor` is a fake that provides information about available
    // and active language models (LLMs).
    const profileAccessor: ILlmProviderAccessor = {
      // `getChatProfiles` returns a list of fake profile names.
      getChatProfiles: () => ['m1', 'm2'],
      // `getActiveChatProfile` returns the currently selected fake profile.
      getActiveChatProfile: () => 'm2'
    };

    // `posted` is an array that will capture any messages sent *to* the webview
    // by the `ChatWebviewViewProvider`. This helps us check if the provider sends the
    // correct responses.
    const posted: MessageFromTheExtensionToTheWebview[] = [];

    // `webview` is a comprehensive fake implementation of the `IWebview` interface.
    // It simulates the behavior of a VS Code webview panel.
    const webview = createMockWebview(posted);

    // `webviewView` is a fake `IWebviewView` which acts as a container for our `webview`.
    // It initially has a title, which we expect the `ChatWebviewViewProvider` to clear.
    const webviewView = createMockWebviewView(webview, 'SUGGESTIO: CHAT');

    // `tokensEmitted` will store the full prompts sent to the `chatAgent`.
    const promptsSent: IPrompt[] = [];
    // `chatAgent` is a fake `IChatAgent` that simulates the AI's response logic.
    const chatAgent = createMockChatAgent();
    chatAgent.run = jest.fn(async (prompt: IPrompt) => {
      eventBus.emit('agent:token', { token: 'tok1', type: 'content' });
      eventBus.emit('agent:token', { token: 'tok2', type: 'content' });
      promptsSent.push(prompt); // Record the prompt that was processed.
      return Promise.resolve(); // Simulate successful completion.
    });

    // `promptContextBuilder` is a simple fake builder object that returns an empty string by default.
    // This context is typically added to the user's prompt before sending it to the AI.
    const promptContextBuilder = createMockPromptContextBuilder('');

    // `receivedArgs` will capture the arguments passed to `getChatWebviewContent`.
    // We initialize it to `null` and expect it to be populated.
    let receivedArgs: any | null = null;
    // `getChatWebviewContent` is a fake function that generates the HTML for the webview.
    // It captures its arguments and returns a simple HTML string for verification.
    const getChatWebviewContent = (args: any) => {
      receivedArgs = args; // Store the arguments for assertion.
      return `HTML for ${args.initialState.chatProfileIds.join(',')}`; // Return a custom HTML string based on profiles.
    };

    const recorded: IStoredChatMessage[] = [];
    const chatHistoryManager = createMockPersistentHistoryManager(recorded);

    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager, chatAgent, promptContextBuilder, profileAccessor, getChatWebviewContent, fileReader };

    // ********************************************************************************
    //  Instantiate the ChatWebviewViewProvider with all our fake dependencies.
    // ********************************************************************************
    const webViewViewProvider = createTestProvider(deps);

    // ********************************************************************************
    //  Call `resolveWebviewView` which is the method VS Code calls to initialize the webview.
    // ********************************************************************************
    await webViewViewProvider.resolveWebviewView(webviewView);

    // ********************************************************************************
    //  Assertions: Verify that the webview and its options are set up correctly.
    // ********************************************************************************

    // Expect the webview's title to be cleared by the provider.
    expect(webviewView.title).toBe('');
    // Expect webview options to be defined (i.e., not `undefined`).
    expect(webview.options).toBeDefined();
    // Expect scripts to be enabled in the webview for interactivity.
    expect(webview.options?.enableScripts).toBe(true);
    // Expect the `extensionUri` to be registered as a local resource root,
    // allowing the webview to load resources from our extension.
    expect(webview.options?.localResourceRoots?.[0]?.fsPath).toBe(extensionUri.fsPath);

    // ********************************************************************************
    //  Assertions: Verify that `getChatWebviewContent` was called with the correct arguments.
    // ********************************************************************************

    // Expect `receivedArgs` to have been populated (not null).
    expect(receivedArgs).not.toBeNull();
    // Expect the profiles passed to `getChatWebviewContent` to match our fake list.
    expect(receivedArgs!.initialState.chatProfileIds).toEqual(['m1', 'm2']);
    // Expect the active profile to match our fake active profile.
    expect(receivedArgs!.initialState.activeChatProfileId).toBe('m2');
    
    // Check security parameters
    expect(receivedArgs!.nonce).toBeDefined();
    expect(typeof receivedArgs!.nonce).toBe('string');
    expect(receivedArgs!.nonce.length).toBeGreaterThan(0);
    expect(receivedArgs!.cspSource).toBe('vscode-resource:');

    // Expect the webview's HTML content to be set to the value returned by our fake `getChatWebviewContent`.
    expect(webview.html).toBe('HTML for m1,m2');

    // ********************************************************************************
    //  Simulate a message being sent *from* the webview (e.g., user typing a message).
    // ********************************************************************************

    // Call the handler to simulate sending a 'sendMessage' command with user text.
    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.SEND_MESSAGE, text: 'hello' });
    }

    // ********************************************************************************
    //  Assertions: Verify the messages posted *to* the webview (AI's response).
    // ********************************************************************************

    // Expect the `posted` array to contain the tokens emitted by our fake `logicHandler`,
    // followed by a 'completion' message indicating the end of the response.
    expect(posted).toEqual([
      { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'tok1', tokenType: 'content' }, // First token.
      { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'tok2', tokenType: 'content' }, // Second token.
      { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.COMPLETION, text: '' } // Completion message.
    ]);

    // ********************************************************************************
    //  Assertions: Verify the prompt sent to the `logicHandler`.
    // ********************************************************************************

    // Expect only one prompt to have been processed.
    expect(promptsSent.length).toBe(1);
    const chatHistory: IChatMessage[] = promptsSent[0].generateChatHistory();
    expect(chatHistory.length).toBe(2);

    expect(chatHistory[0]).toEqual({ role: 'system', content: `${SYSTEM_PROMPTS.AGENT}` });
    expect(chatHistory[1]).toEqual({ role: 'user', content: 'hello' });

  });

  it('does not add promptContext to chat history user messages when saving conversation history', async () => {
    // Ensures that any dynamic prompt context or extra prompt metadata injected during prompt generation
    // is kept separate and is not persisted into the stored chat history for user messages.
    const eventBus = new EventBus();
    const vscodeApi = createMockVscodeApi();
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };
    const posted: MessageFromTheExtensionToTheWebview[] = [];
    const webview = createMockWebview(posted);
    const webviewView = createMockWebviewView(webview, 'X');

    const recorded: IStoredChatMessage[] = [];
    const chatHistoryManager = createMockPersistentHistoryManager(recorded);

    const { configContainer } = createMocks();
    const config = configContainer.config;
    config.activeChatProfile = 'p';
    config.profiles = { 'p': { model: 'm', isApiKeyRequired: false } };
    
    // Use the real Agent
    const { Agent } = await import('../../src/agent/agent.js');
    const chatAgent = new Agent({ configContainer: createMockConfigContainer(config), chatHistoryManager, eventBus });

    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager, chatAgent, profileAccessor, configContainer };
    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.SEND_MESSAGE, text: 'hello' });
    }

    expect(recorded.length).toBeGreaterThan(0);
    expect(recorded[0]).toEqual({ role: 'user', content: 'hello' });
  });

  it('emits modelChanged and calls clearHistory and reports errors', async () => {
    const eventBus = new EventBus();
    const vscodeApi = createMockVscodeApi();
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };
    const responseMessages: MessageFromTheExtensionToTheWebview[] = [];
    const webview = createMockWebview(responseMessages);
    const webviewView = createMockWebviewView(webview, 'X');

    const chatAgent = createMockChatAgent();
    chatAgent.run = jest.fn(async () => { throw new Error('boom'); });
    const chatHistoryManager = createMockPersistentHistoryManager();

    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager, chatAgent, profileAccessor };
    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    let emittedModel: string = '';
    eventBus.on('chatProfileChanged', (m: string) => { emittedModel = m; });

    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.CHAT_PROFILE_CHANGED, model: 'new-model' });
    }
    expect(emittedModel).toBe('new-model');

    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.CLEAR_HISTORY });
    }
    expect(chatHistoryManager.clearHistory).toHaveBeenCalled();

    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.SEND_MESSAGE, text: 'x' });
    }
    const last = responseMessages[responseMessages.length - 1];
    expect(last).toMatchObject({ text: expect.stringContaining('Sorry, there was an error processing your request') });
  });

  it('ignores unknown commands (no-op branch)', async () => {
    const eventBus = new EventBus();
    const vscodeApi = createMockVscodeApi();
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };
    const responseMessages: MessageFromTheExtensionToTheWebview[] = [];
    const webview = createMockWebview(responseMessages);
    const webviewView = createMockWebviewView(webview, 'X');

    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager: createMockPersistentHistoryManager(), profileAccessor };
    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    if (webview.__handler) {
      await webview.__handler({ command: 'unknown' });
    }
    expect(responseMessages.length).toBe(0);
  });

  it('anonymizes context if anonymizer is provided', async () => {
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };
    const webview = createMockWebview();
    const webviewView = createMockWebviewView(webview, 'X');

    const promptsSent: IPrompt[] = [];
    const chatAgent = createMockChatAgent();
    chatAgent.run = jest.fn(async (prompt: IPrompt) => {
      promptsSent.push(prompt);
      return Promise.resolve();
    });

    const chatHistoryManager = createMockPersistentHistoryManager();

    const eventBus = new EventBus();
    const vscodeApi = createMockVscodeApi();

    const { configContainer } = createMocks();
    const config = configContainer.config;
    config.anonymizerInstance = {
      anonymize: (text: string) => text.replace('SECRET', 'ANONYMIZED'),
      deanonymize: (text: string) => text,
      createStreamingDeanonymizer: () => ({
        process: (chunk: string) => ({ processed: chunk, buffer: '' }),
        flush: () => ''
      })
    };

    const promptContextBuilder = createMockPromptContextBuilder('');
    promptContextBuilder.buildPromptContext = jest.fn(async (opts: any) => opts?.includeActiveEditor ? 'This is a SECRET' : '');
    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager, chatAgent, profileAccessor, configContainer, promptContextBuilder };

    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.SEND_MESSAGE, text: 'hello' });
    }

    expect(promptsSent.length).toBe(1);
    const chatHistory = promptsSent[0].generateChatHistory();
    // By default, context is empty, so content should be just the agent prompt
    expect(chatHistory[0].content).toBe(SYSTEM_PROMPTS.AGENT);
    expect(chatHistory[0].content).not.toContain('SECRET');
  });

  it('anonymizes context if the builder provides it (verifies wiring)', async () => {
    const vscodeApi = createMockVscodeApi();
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };
    const webview = createMockWebview();
    const webviewView = createMockWebviewView(webview, 'X');

    const promptsSent: IPrompt[] = [];
    const chatAgent = createMockChatAgent();
    chatAgent.run = jest.fn(async (prompt: IPrompt) => {
      promptsSent.push(prompt);
      return Promise.resolve();
    });

    const chatHistoryManager = createMockPersistentHistoryManager();

    const eventBus = new EventBus();
    const { configContainer } = createMocks();
    const config = configContainer.config;
    config.anonymizerInstance = {
      anonymize: (text: string) => text.replace('SECRET', 'ANONYMIZED'),
      deanonymize: (text: string) => text,
      createStreamingDeanonymizer: () => ({
        process: (chunk: string) => ({ processed: chunk, buffer: '' }),
        flush: () => ''
      })
    };

    const promptContextBuilder = createMockPromptContextBuilder('This is a SECRET');
    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager, chatAgent, profileAccessor, configContainer, promptContextBuilder };

    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.SEND_MESSAGE, text: 'hello' });
    }

    expect(promptsSent.length).toBe(1);
    const chatHistory = promptsSent[0].generateChatHistory();
    // Verify that the 'SECRET' from the builder was passed through the anonymizer
    expect(chatHistory[0].content).toContain('This is a ANONYMIZED');
    expect(chatHistory[0].content).not.toContain('SECRET');
  });

  it('aborts request and stops sending tokens when cancelRequest is received', async () => {
    const vscodeApi = createMockVscodeApi();
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };

    const posted: MessageFromTheExtensionToTheWebview[] = [];
    const webview = createMockWebview(posted);
    const webviewView = createMockWebviewView(webview, 'X');

    const eventBus = new EventBus();

    let signalAtFetch: AbortSignal | undefined;
    const chatAgent = createMockChatAgent();
    chatAgent.run = jest.fn(async (_prompt: IPrompt, signal?: AbortSignal) => {
      signalAtFetch = signal;
      eventBus.emit('agent:token', { token: 'tok1', type: 'content' });

      // Simulate cancellation mid-stream
      if (webview.__handler) {
        await webview.__handler({ command: WEBVIEW_COMMANDS.CANCEL_REQUEST });
      }

      eventBus.emit('agent:token', { token: 'tok2', type: 'content' });

      if (signal?.aborted) {
        throw new Error('AbortError');
      }
    });

    const chatHistoryManager = createMockPersistentHistoryManager();

    const mocks = createMocks();
    const deps = { ...mocks, eventBus, vscodeApi, chatHistoryManager, chatAgent, profileAccessor };

    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.SEND_MESSAGE, text: 'hello' });
    }

    // Verify signal was aborted
    expect(signalAtFetch).toBeDefined();
    expect(signalAtFetch?.aborted).toBe(true);

    // Verify only the first token was posted, followed by a completion message
    expect(posted).toEqual([
      { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'tok1', tokenType: 'content' },
      { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.COMPLETION, text: '' }
    ]);
  });

  it('newChat clears history and posts message to webview', async () => {
    const vscodeApi = createMockVscodeApi();
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };
    const posted: MessageFromTheExtensionToTheWebview[] = [];
    const webview = createMockWebview(posted);
    const webviewView = createMockWebviewView(webview, 'X');

    let newSessionCalled = false;
    const chatHistoryManager = createMockPersistentHistoryManager();
    chatHistoryManager.newSession.mockImplementation(() => { newSessionCalled = true; });

    const { configContainer } = createMocks();
    const config = configContainer.config;

    const eventBus = new EventBus();

    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager, chatAgent: { run: async () => { } }, profileAccessor, configContainer: createMockConfigContainer(config) };

    const provider = createTestProvider(deps);

    // Test newChat before resolveWebviewView (view is undefined)
    provider.newChat();
    expect(newSessionCalled).toBe(true);
    expect(posted.length).toBe(0);

    newSessionCalled = false;
    await provider.resolveWebviewView(webviewView);
    provider.newChat();
    expect(newSessionCalled).toBe(true);
    expect(posted).toContainEqual({ command: EXTENSION_COMMANDS.NEW_CHAT });
  });

  it('handles viewDiff command by calling diffManager.showDiff', async () => {
    const vscodeApi = createMockVscodeApi();
    const eventBus = new EventBus();
    const diffManager = createMockDiffManager();
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };

    const webview = createMockWebview();
    const webviewView = createMockWebviewView(webview, 'X');

    const { configContainer } = createMocks();
    const config = configContainer.config;

    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager: createMockPersistentHistoryManager(), chatAgent: { run: async () => { } }, profileAccessor, configContainer: createMockConfigContainer(config), diffManager };
    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    // 1. First trigger a confirmation request to populate the active diffs map
    const toolCallId = 'call-123';
    const diffData = { oldContent: 'old', newContent: 'new', filePath: 'test.ts' };
    
    eventBus.emit('agent:requestConfirmation', {
      toolCallId,
      toolName: 'write_file',
      message: 'test',
      diffData
    });

    // 2. Simulate the webview sending 'viewDiff'
    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.VIEW_DIFF, toolCallId });
    }

    expect(diffManager.showDiff).toHaveBeenCalledWith(diffData.filePath, diffData.oldContent, diffData.newContent);
  });

  it('closes the diff when confirmToolCall is received with a "deny" decision', async () => {
    const vscodeApi = createMockVscodeApi();
    const eventBus = new EventBus();
    const diffManager = createMockDiffManager();
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };

    const webview = createMockWebview();
    const webviewView = createMockWebviewView(webview, 'X');

    const { configContainer } = createMocks();
    const config = configContainer.config;

    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager: createMockPersistentHistoryManager(), chatAgent: { run: async () => { } }, profileAccessor, configContainer: createMockConfigContainer(config), diffManager };
    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    // 1. First trigger a confirmation request to populate the active diffs map
    const toolCallId = 'call-deny-test';
    const filePath = 'sensitive-file.ts';
    const diffData = { oldContent: 'old', newContent: 'new', filePath };
    
    eventBus.emit('agent:requestConfirmation', {
      toolCallId,
      toolName: 'write_file',
      message: 'test',
      diffData
    });

    // 2. Simulate the webview sending 'confirmToolCall' with 'deny'
    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.CONFIRM_TOOL_CALL, toolCallId, decision: 'deny' });
    }

    // 3. Verify that closeDiff was called with the correct file path
    expect(diffManager.closeDiff).toHaveBeenCalledWith(filePath);
  });

  it('handles agent:maxIterationsReached event', async () => {
    const vscodeApi = createMockVscodeApi();
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };
    const posted: MessageFromTheExtensionToTheWebview[] = [];
    const webview = createMockWebview(posted);
    const webviewView = createMockWebviewView(webview, 'X');

    const eventBus = new EventBus();
    const { configContainer } = createMocks();
    const config = configContainer.config;

    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager: createMockPersistentHistoryManager(), chatAgent: { run: async () => { } }, profileAccessor, configContainer: createMockConfigContainer(config) };
    const provider = createTestProvider(deps);

    // Event before resolveWebviewView
    eventBus.emit('agent:maxIterationsReached', { maxIterations: CONFIG_DEFAULTS.MAX_AGENT_ITERATIONS });
    expect(posted.length).toBe(0);

    await provider.resolveWebviewView(webviewView);
    eventBus.emit('agent:maxIterationsReached', { maxIterations: 10 });
    expect(posted.length).toBe(1);
    const lastPosted = posted[0];
    if ('text' in lastPosted) {
      expect(lastPosted.text).toContain('Max iterations reached (10)');
    }
  });

  it('cancelRequest does nothing if no abortController', async () => {
    const vscodeApi = createMockVscodeApi();
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };
    const webview = createMockWebview();
    const webviewView = createMockWebviewView(webview, 'X');

    const mocks = createMocks();
    const eventBus = new EventBus();

    const deps = { ...mocks, eventBus, vscodeApi, chatHistoryManager: createMockPersistentHistoryManager(), chatAgent: { run: async () => { } }, profileAccessor };
    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);
    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.CANCEL_REQUEST });
    }
  });

  it('passes reasoning tokens with tokenType to webview', async () => {
    const eventBus = new EventBus();
    const vscodeApi = createMockVscodeApi();
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };

    const posted: MessageFromTheExtensionToTheWebview[] = [];
    const webview = createMockWebview(posted);
    const webviewView = createMockWebviewView(webview, 'X');

    const chatAgent = createMockChatAgent();
    chatAgent.run = jest.fn(async () => {
      eventBus.emit('agent:token', { token: 'thought', type: 'reasoning' });
      eventBus.emit('agent:token', { token: 'result', type: 'content' });
      return Promise.resolve();
    });

    const { configContainer } = createMocks();
    const config = configContainer.config;

    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager: createMockPersistentHistoryManager(), chatAgent, profileAccessor, configContainer: createMockConfigContainer(config) };
    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.SEND_MESSAGE, text: 'hello' });
    }

    expect(posted).toEqual([
      { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'thought', tokenType: 'reasoning' },
      { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'result', tokenType: 'content' },
      { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.COMPLETION, text: '' }
    ]);
  });

  it('posts tool_end message to webview when agent:toolEnd is emitted', async () => {
    const vscodeApi = createMockVscodeApi();
    const eventBus = new EventBus();
    const posted: MessageFromTheExtensionToTheWebview[] = [];
    const webview = createMockWebview(posted);
    const webviewView = createMockWebviewView(webview, 'X');

    const { configContainer } = createMocks();
    const config = configContainer.config;

    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager: createMockPersistentHistoryManager(), chatAgent: { run: async () => { } }, configContainer: createMockConfigContainer(config) };
    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    const toolCallId = 'call-123';
    const toolName = 'testTool';
    const result = 'execution result';
    const success = true;

    eventBus.emit('agent:toolEnd', { toolCallId, toolName, result, success });

    expect(posted).toContainEqual({
      sender: MESSAGE_SENDERS.ASSISTANT,
      type: EXTENSION_EVENTS.TOOL_END,
      toolCallId,
      toolName,
      result,
      success
    });
  });

  it('posts tool_start message to webview when agent:toolStart is emitted', async () => {
    const vscodeApi = createMockVscodeApi();
    const eventBus = new EventBus();
    const posted: MessageFromTheExtensionToTheWebview[] = [];
    const webview = createMockWebview(posted);
    const webviewView = createMockWebviewView(webview, 'X');

    const { configContainer } = createMocks();
    const config = configContainer.config;

    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager: createMockPersistentHistoryManager(), chatAgent: { run: async () => { } }, configContainer: createMockConfigContainer(config) };
    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    const toolCallId = 'call-123';
    const toolName = 'testTool';
    const args = '{"arg1": "val1"}';

    eventBus.emit('agent:toolStart', { toolCallId, toolName, args });

    expect(posted).toContainEqual({
      sender: MESSAGE_SENDERS.ASSISTANT,
      type: EXTENSION_EVENTS.TOOL_START,
      toolCallId,
      toolName,
      displayMessage: 'formatted-message',
      args,
      uiOptions: {}
    });
  });

  it('_sendCompletionMessage does nothing if _view is undefined', async () => {
    const vscodeApi = createMockVscodeApi();
    const profileAccessor: ILlmProviderAccessor = { getChatProfiles: () => [], getActiveChatProfile: () => '' };
    const webview = createMockWebview();
    const webviewView = createMockWebviewView(webview, 'X');

    const eventBus = new EventBus();
    const { configContainer } = createMocks();
    const config = configContainer.config;

    const chatAgent = {
        run: async () => {
          // Simulate view being cleared during request
          provider._view = undefined;
          return Promise.resolve();
        }
    };
    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager: createMockPersistentHistoryManager(), chatAgent, profileAccessor, configContainer: createMockConfigContainer(config) };
    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);
    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.SEND_MESSAGE, text: 'hello' });
    }

    expect(provider._view).toBeUndefined();
  });

  it('lazily resolves API key if missing when sending a message', async () => {
    const vscodeApi = createMockVscodeApi();
    const eventBus = new EventBus();
    const { configContainer } = createMocks();
    const config = configContainer.config;
    config.activeChatProfile = 'test-profile';
    config.profiles = {
        'test-profile': {
          model: 'test-model',
          apiKeyIdentifier: 'TEST_KEY'
          // resolvedApiKey is missing
        }
    };

    const profileAccessor = { getChatProfiles: () => ['test-profile'], getActiveChatProfile: () => 'test-profile' };
    const deps = { ...createMocks(), eventBus, vscodeApi, chatHistoryManager: createMockPersistentHistoryManager(), chatAgent: { run: async () => { } }, profileAccessor, configContainer: createMockConfigContainer(config) };
    const provider = createTestProvider(deps);

    const webview = createMockWebview();
    const webviewView = createMockWebviewView(webview, 'X');
    await provider.resolveWebviewView(webviewView);

    const updateProvidersSpy = jest.spyOn(configProcessor, 'updateProviders');

    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.SEND_MESSAGE, text: 'hello' });
    }

    expect(updateProvidersSpy).toHaveBeenCalledWith(expect.objectContaining({ activeChatProfile: config.activeChatProfile }), expect.anything(), expect.anything(), expect.anything(), true);
    updateProvidersSpy.mockRestore();
  });

  it('does not prompt for a missing completion API key when sending a chat message', async () => {
    const vscodeApi = createMockVscodeApi();
    const eventBus = new EventBus();
    const mocks = createMocks();
    const { configContainer, secretManager } = mocks;
    const config = configContainer.config;
    config.activeChatProfile = 'chat-profile';
    config.activeCompletionProfile = 'completion-profile';
    config.profiles = {
        'chat-profile': {
          model: 'chat-model',
          endpoint: 'https://chat.example.com/v1/chat/completions',
          apiKeyIdentifier: 'CHAT_API_KEY'
        },
        'completion-profile': {
          model: 'completion-model',
          endpoint: 'https://completion.example.com/v1/chat/completions',
          apiKeyIdentifier: 'COMPLETION_API_KEY'
        }
    };

    secretManager.getSecret.mockResolvedValue(undefined);

    const profileAccessor: ILlmProviderAccessor = {
      getChatProfiles: () => ['chat-profile'],
      getActiveChatProfile: () => 'chat-profile'
    };
    const deps = {
      ...mocks,
      eventBus,
      vscodeApi,
      chatHistoryManager: createMockPersistentHistoryManager(),
      chatAgent: { run: async () => { } },
      profileAccessor
    };
    const provider = createTestProvider(deps);

    const webview = createMockWebview();
    const webviewView = createMockWebviewView(webview, 'X');
    await provider.resolveWebviewView(webviewView);

    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.SEND_MESSAGE, text: 'hello' });
    }

    expect(secretManager.getOrRequestAPIKey.mock.calls).toEqual([['CHAT_API_KEY']]);
  });

  it('refreshes profile metadata after editing an API key', async () => {
    const vscodeApi = createMockVscodeApi();
    const eventBus = new EventBus();
    const mocks = createMocks();
    const { configContainer, secretManager } = mocks;
    const config = configContainer.config;
    config.activeChatProfile = 'test-profile';
    config.activeCompletionProfile = 'test-profile';
    config.profiles = {
        'test-profile': {
          model: 'test-model',
          endpoint: 'https://example.com/v1/chat/completions',
          apiKeyIdentifier: 'TEST_KEY'
        }
    };

    let storedKey: string | undefined;
    secretManager.getSecret.mockImplementation(async () => storedKey);
    secretManager.updateAPIKey.mockImplementation(async () => {
      storedKey = 'new-key';
    });

    const profileAccessor: ILlmProviderAccessor = {
      getChatProfiles: () => ['test-profile'],
      getActiveChatProfile: () => 'test-profile'
    };
    const posted: MessageFromTheExtensionToTheWebview[] = [];
    const webview = createMockWebview(posted);
    const webviewView = createMockWebviewView(webview, 'X');
    const deps = {
      ...mocks,
      eventBus,
      vscodeApi,
      chatHistoryManager: createMockPersistentHistoryManager(),
      profileAccessor
    };
    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.EDIT_API_KEY, identifier: 'TEST_KEY' });
    }
    await new Promise(resolve => setTimeout(resolve, 0));

    const metadataUpdate = findProfileMetadataUpdate(posted);
    expect(metadataUpdate?.metadata).toEqual([
      expect.objectContaining({ id: 'test-profile', hasApiKey: true })
    ]);
  });

  it('refreshes profile metadata after deleting an API key', async () => {
    const vscodeApi = createMockVscodeApi();
    const eventBus = new EventBus();
    const mocks = createMocks();
    const { configContainer, secretManager } = mocks;
    const config = configContainer.config;
    config.activeChatProfile = 'test-profile';
    config.activeCompletionProfile = 'test-profile';
    config.profiles = {
        'test-profile': {
          model: 'test-model',
          endpoint: 'https://example.com/v1/chat/completions',
          apiKeyIdentifier: 'TEST_KEY'
        }
    };

    let storedKey: string | undefined = 'existing-key';
    secretManager.getSecret.mockImplementation(async () => storedKey);
    secretManager.deleteSecret.mockImplementation(async () => {
      storedKey = undefined;
    });

    const profileAccessor: ILlmProviderAccessor = {
      getChatProfiles: () => ['test-profile'],
      getActiveChatProfile: () => 'test-profile'
    };
    const posted: MessageFromTheExtensionToTheWebview[] = [];
    const webview = createMockWebview(posted);
    const webviewView = createMockWebviewView(webview, 'X');
    const deps = {
      ...mocks,
      eventBus,
      vscodeApi,
      chatHistoryManager: createMockPersistentHistoryManager(),
      profileAccessor
    };
    const provider = createTestProvider(deps);

    await provider.resolveWebviewView(webviewView);

    if (webview.__handler) {
      await webview.__handler({ command: WEBVIEW_COMMANDS.DELETE_API_KEY, identifier: 'TEST_KEY' });
    }
    await new Promise(resolve => setTimeout(resolve, 0));

    const metadataUpdate = findProfileMetadataUpdate(posted);
    expect(metadataUpdate?.metadata).toEqual([
      expect.objectContaining({ id: 'test-profile', hasApiKey: false })
    ]);
  });
});
