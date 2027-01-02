import { describe, it, beforeEach, expect, jest } from "@jest/globals";
import { Agent } from "../../src/agent/agent.js";
import { IChatHistoryManager, IChatMessage, IPrompt, IToolImplementation, ToolCall, ILlmProvider, IStoredChatMessage } from "../../src/types.js";
import { EventBus } from "../../src/utils/eventBus.js";
import { CONFIG_DEFAULTS } from "../../src/constants/config.js";
import { FakeProvider, createMockHistoryManager, createDefaultConfig } from "../testUtils.js";
import { z } from "zod";

describe("Agent Max Iterations Event", () => {
    let mockChatHistoryManager: IChatHistoryManager;
    let mockChatHistory: IStoredChatMessage[];
    let mockPrompt: IPrompt;
    let eventBus: EventBus;

    beforeEach(() => {
        mockChatHistory = [];
        mockChatHistoryManager = createMockHistoryManager(mockChatHistory);
        mockPrompt = {
            generateChatHistory: () => [{ role: 'user', content: 'Hi' }],
        };
        eventBus = new EventBus();
    });

    it("emits agent:maxIterationsReached when limit is hit", async () => {
        const toolCall: ToolCall = {
            id: "call_loop",
            type: "function",
            function: { name: "loop_tool", arguments: "{}" }
        };
        const response: IChatMessage = {
            role: "assistant",
            content: "Looping...",
            tool_calls: [toolCall]
        };

        const provider: jest.Mocked<ILlmProvider> = {
             query: jest.fn(),
             queryStream: jest.fn(async () => {
                 return [response];
             })
        };

        const mockTool: IToolImplementation = {
            definition: { name: "loop_tool", description: "Loop", parameters: { type: "object", properties: {} } },
            schema: z.any(),
            execute: jest.fn(async () => ({ content: "Loop Result", success: true }))
        };

        const config = createDefaultConfig({
            llmProviderForChat: provider,
            maxAgentIterations: 2 
        });

        const agent = new Agent({
                    configContainer: { config, rawConfigs: { default: '{}' } },
                    chatHistoryManager: mockChatHistoryManager,
                    tools: [mockTool],
                    eventBus: eventBus
                });

        const eventSpy = jest.fn();
        eventBus.on('agent:maxIterationsReached', eventSpy);

        await agent.run(mockPrompt);

        expect(provider.queryStream).toHaveBeenCalledTimes(2);
        expect(eventSpy).toHaveBeenCalledWith({ maxIterations: 2 });
    });

    it("does NOT emit agent:maxIterationsReached when the final response arrives on the last allowed iteration", async () => {
        // Regression for a false max-iterations halt: with a limit of 2, the
        // first iteration requests a tool and the second returns the final
        // summary with no tool calls. The loop exits normally, so using the last
        // allowed iteration to finish must not emit maxIterationsReached.
        const toolCall: ToolCall = {
            id: "call_once",
            type: "function",
            function: { name: "loop_tool", arguments: "{}" }
        };
        const toolCallResponse: IChatMessage = {
            role: "assistant",
            content: "Calling tool...",
            tool_calls: [toolCall]
        };
        const finalResponse: IChatMessage = {
            role: "assistant",
            content: "Summary of completed work."
        };
        const provider = new FakeProvider([toolCallResponse, finalResponse]);

        const mockTool: IToolImplementation = {
            definition: { name: "loop_tool", description: "Loop", parameters: { type: "object", properties: {} } },
            schema: z.any(),
            execute: jest.fn(async () => ({ content: "Loop Result", success: true }))
        };

        const config = createDefaultConfig({
            llmProviderForChat: provider,
            maxAgentIterations: 2
        });

        const agent = new Agent({
            configContainer: { config, rawConfigs: { default: '{}' } },
            chatHistoryManager: mockChatHistoryManager,
            tools: [mockTool],
            eventBus
        });

        const eventSpy = jest.fn();
        eventBus.on('agent:maxIterationsReached', eventSpy);

        await agent.run(mockPrompt);

        expect(provider.queryCount).toBe(2);
        expect(eventSpy).not.toHaveBeenCalled();
    });

    it("does NOT emit agent:maxIterationsReached when an empty response stops the last allowed iteration", async () => {
        // An empty response stops the agent without exhausting a tool-call
        // loop, even when it happens on the only allowed iteration. It should
        // not be reported as a max-iterations halt with a Continue button.
        const provider = new FakeProvider([]);

        const config = createDefaultConfig({
            llmProviderForChat: provider,
            maxAgentIterations: 1
        });

        const agent = new Agent({
            configContainer: { config, rawConfigs: { default: '{}' } },
            chatHistoryManager: mockChatHistoryManager,
            tools: [],
            eventBus
        });

        const eventSpy = jest.fn();
        eventBus.on('agent:maxIterationsReached', eventSpy);

        await agent.run(mockPrompt);

        expect(eventSpy).not.toHaveBeenCalled();
    });

    it("does NOT emit agent:maxIterationsReached when finished before limit", async () => {
        // Returns empty array to stop
        const provider: jest.Mocked<ILlmProvider> = {
             query: jest.fn(),
             queryStream: jest.fn(async () => {
                 return [];
             })
        };

        const config = createDefaultConfig({
            llmProviderForChat: provider,
            maxAgentIterations: CONFIG_DEFAULTS.MAX_AGENT_ITERATIONS
        });

        const agent = new Agent({
            configContainer: { config, rawConfigs: { default: '{}' } },
            chatHistoryManager: mockChatHistoryManager,
            tools: [],
            eventBus
        });

        const eventSpy = jest.fn();
        eventBus.on('agent:maxIterationsReached', eventSpy);

        await agent.run(mockPrompt);

        expect(eventSpy).not.toHaveBeenCalled();
    });
});