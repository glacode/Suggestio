import { describe, it, expect, jest, beforeEach } from "@jest/globals";
import { WriteFileTool } from "../../src/tools/writeFileTool.js";
import { IWorkspaceProvider, IPathResolver, IFileContentReader, IFileContentWriter, IDirectoryCreator, IEventBus, IIgnoreManager, IUserConfirmationPayload } from "../../src/types.js";
import { AGENT_MESSAGES } from "../../src/constants/messages.js";
import { createMockPathResolver, createMockFileContentReader, createMockWorkspaceProvider, createMockEventBus, createMockIgnoreManager, createMockFileContentWriter, createMockConfigContainer, createMockDirectoryCreator } from "../testUtils.js";

describe("WriteFileTool", () => {
    let tool: WriteFileTool;
    let workspaceProvider: jest.Mocked<IWorkspaceProvider>;
    let fileReader: jest.Mocked<IFileContentReader>;
    let fileWriter: jest.Mocked<IFileContentWriter>;
    let pathResolver: jest.Mocked<IPathResolver>;
    let eventBus: jest.Mocked<IEventBus>;
    let ignoreManager: jest.Mocked<IIgnoreManager>;
    let directoryCreator: jest.Mocked<IDirectoryCreator>;
    const mockRootPath = "/root";

    beforeEach(() => {
        workspaceProvider = createMockWorkspaceProvider();
        workspaceProvider.rootPath.mockReturnValue(mockRootPath);
        
        fileReader = createMockFileContentReader();
        fileWriter = createMockFileContentWriter();
        pathResolver = createMockPathResolver();
        eventBus = createMockEventBus();
        ignoreManager = createMockIgnoreManager();
        ignoreManager.shouldIgnore.mockResolvedValue(false);
        directoryCreator = createMockDirectoryCreator();

        const mockConfigContainer = createMockConfigContainer();
        tool = new WriteFileTool(workspaceProvider, fileReader, fileWriter, directoryCreator, pathResolver, eventBus, ignoreManager, mockConfigContainer);
    });

    it("should have the correct definition", () => {
        expect(tool.definition.name).toBe("write_file");
        expect(tool.definition.description).toContain("Write the full content to a file");
    });

    it("should return error if no workspace is open", async () => {
        workspaceProvider.rootPath.mockReturnValue(undefined);
        const result = await tool.execute({ path: "test.ts", content: "test" });
        expect(result.success).toBe(false);
        expect(result.content).toBe(AGENT_MESSAGES.ERROR_NO_WORKSPACE);
    });

    it("should return error if path is outside workspace", async () => {
        workspaceProvider.rootPath.mockReturnValue(mockRootPath);
        // pathResolver join/resolve will use real path.join/resolve via mock
        const result = await tool.execute({ path: "../test.ts", content: "test" });
        expect(result.success).toBe(false);
        expect(result.content).toBe(AGENT_MESSAGES.ERROR_PATH_OUTSIDE_WORKSPACE);
    });

    it("should return error if path resolves to a sibling directory sharing the workspace root prefix", async () => {
        const result = await tool.execute({ path: "../root-evil/file.ts", content: "test" });
        expect(result.success).toBe(false);
        expect(result.content).toBe(AGENT_MESSAGES.ERROR_PATH_OUTSIDE_WORKSPACE);
    });

    it("should reject an absolute path before any file operation, even when it points inside the workspace", async () => {
        const result = await tool.execute({ path: `${mockRootPath}/test.ts`, content: "test" });
        expect(result.success).toBe(false);
        expect(result.content).toBe(AGENT_MESSAGES.ERROR_ABSOLUTE_PATH_NOT_SUPPORTED);
        expect(fileReader.read).not.toHaveBeenCalled();
        expect(directoryCreator.mkdir).not.toHaveBeenCalled();
        expect(fileWriter.write).not.toHaveBeenCalled();
    });

    it("should reject an absolute path outside the workspace with the absolute-path reason", async () => {
        const result = await tool.execute({ path: "/etc/passwd", content: "test" });
        expect(result.success).toBe(false);
        expect(result.content).toBe(AGENT_MESSAGES.ERROR_ABSOLUTE_PATH_NOT_SUPPORTED);
        expect(fileReader.read).not.toHaveBeenCalled();
        expect(directoryCreator.mkdir).not.toHaveBeenCalled();
        expect(fileWriter.write).not.toHaveBeenCalled();
    });

    it("should return error if path is ignored", async () => {
        ignoreManager.shouldIgnore.mockResolvedValue(true);

        const result = await tool.execute({ path: "test.ts", content: "test" });
        expect(result.success).toBe(false);
        expect(result.content).toBe(AGENT_MESSAGES.ERROR_PATH_IGNORED("test.ts"));
    });

    it("should create missing parent directories before writing", async () => {
        const result = await tool.execute({ path: "task-manager/index.html", content: "<h1>hi</h1>" });

        expect(directoryCreator.mkdir).toHaveBeenCalledWith("/root/task-manager", { recursive: true });
        expect(result.success).toBe(true);
    });

    it("should surface directory-creation failures through the write error channel", async () => {
        directoryCreator.mkdir.mockImplementation(() => {
            throw new Error("boom");
        });

        const result = await tool.execute({ path: "task-manager/index.html", content: "x" });

        expect(result.success).toBe(false);
        expect(result.content).toBe("Error writing to file: boom");
    });

    it("should return an error when the read operation throws", async () => {
        fileReader.read.mockImplementation(() => {
            throw new Error("read boom");
        });

        const result = await tool.execute({ path: "test.ts", content: "new content" });

        expect(result.success).toBe(false);
        expect(result.content).toBe("Error reading file test.ts: read boom");
        expect(fileWriter.write).not.toHaveBeenCalled();
        expect(directoryCreator.mkdir).not.toHaveBeenCalled();
    });

    it("should request confirmation and write if allowed", async () => {
        const filePath = "test.ts";
        const content = "new content";
        const toolCallId = "call1";
        fileReader.read.mockReturnValue("old content");

        // Mock eventBus to simulate user confirmation
        // Capture the callback registered by the tool so we can trigger it later
        let userResponseCallback: (payload: IUserConfirmationPayload) => void;
        eventBus.on.mockImplementation((event: string, cb: any) => {
            if (event === "user:confirmationResponse") {
                userResponseCallback = cb;
            }
            return { dispose: () => { } };
        });

        // Simulating the user's decision
        eventBus.emit.mockImplementation((event: string, payload: any) => {
            if (event === 'agent:requestConfirmation' && payload.toolCallId === toolCallId) {
                setImmediate(() => {
                    if (userResponseCallback) {
                        userResponseCallback({ toolCallId, decision: 'allow' });
                    }
                });
            }
            return true;
        });

        const result = await tool.execute({ path: filePath, content }, undefined, toolCallId);

        expect(eventBus.emit).toHaveBeenCalledWith("agent:requestConfirmation", expect.objectContaining({
            toolCallId,
            message: expect.stringContaining(filePath),
            diffData: expect.objectContaining({
                oldContent: "old content",
                newContent: content,
                filePath: filePath
            })
        }));
        expect(fileWriter.write).toHaveBeenCalledWith(expect.stringContaining(filePath), content);
        expect(result.success).toBe(true);
        expect(result.content).toContain(`Successfully wrote ${filePath}`);
    });

    it("should proceed if user chooses 'always-allow-edit'", async () => {
        const filePath = "test.ts";
        const content = "new content";
        const toolCallId = "call1";

        // Capture the callback registered by the tool so we can trigger it later
        let userResponseCallback: (payload: IUserConfirmationPayload) => void;
        eventBus.on.mockImplementation((event: string, cb: any) => {
            if (event === "user:confirmationResponse") {
                userResponseCallback = cb;
            }
            return { dispose: () => { } };
        });

        // When the tool emits 'agent:requestConfirmation', we simulate the user clicking 'Always Allow'
        eventBus.emit.mockImplementation((event: string, payload: any) => {
            if (event === 'agent:requestConfirmation' && payload.toolCallId === toolCallId) {
                setImmediate(() => {
                    if (userResponseCallback) {
                        userResponseCallback({ toolCallId, decision: 'always-allow-edit' });
                    }
                });
            }
            return true;
        });

        const result = await tool.execute({ path: filePath, content }, undefined, toolCallId);

        expect(result.success).toBe(true);
        expect(fileWriter.write).toHaveBeenCalledWith(expect.stringContaining(filePath), content);
    });

    it("should return error if user denies confirmation", async () => {
        const filePath = "test.ts";
        const toolCallId = "call1";

        // Capture the callback registered by the tool so we can trigger it later
        let userResponseCallback: (payload: IUserConfirmationPayload) => void;
        eventBus.on.mockImplementation((event: string, cb: any) => {
            if (event === "user:confirmationResponse") {
                userResponseCallback = cb;
            }
            return { dispose: () => { } };
        });

        // Simulating the user's decision
        eventBus.emit.mockImplementation((event: string, payload: any) => {
            if (event === 'agent:requestConfirmation' && payload.toolCallId === toolCallId) {
                setImmediate(() => {
                    if (userResponseCallback) {
                        userResponseCallback({ toolCallId, decision: 'deny' });
                    }
                });
            }
            return true;
        });

        const result = await tool.execute({ path: filePath, content: "new" }, undefined, toolCallId);

        expect(result.success).toBe(false);
        expect(result.content).toContain(`User denied permission to write to ${filePath}`);
        expect(fileWriter.write).not.toHaveBeenCalled();
    });

    it("should ignore confirmation responses for other tool calls", async () => {
        const filePath = "test.ts";
        const content = "new content";
        const toolCallId = "call1";
        fileReader.read.mockReturnValue("old content");

        // Capture the callback registered by the tool so we can trigger it later
        let userResponseCallback: (payload: IUserConfirmationPayload) => void;
        eventBus.on.mockImplementation((event: string, cb: any) => {
            if (event === "user:confirmationResponse") {
                userResponseCallback = cb;
            }
            return { dispose: () => { } };
        });

        // A foreign response arrives first and must be ignored; the real one follows
        eventBus.emit.mockImplementation((event: string, payload: any) => {
            if (event === 'agent:requestConfirmation' && payload.toolCallId === toolCallId) {
                setImmediate(() => {
                    if (userResponseCallback) {
                        userResponseCallback({ toolCallId: "other-call", decision: 'deny' });
                        userResponseCallback({ toolCallId, decision: 'allow' });
                    }
                });
            }
            return true;
        });

        const result = await tool.execute({ path: filePath, content }, undefined, toolCallId);

        expect(result.success).toBe(true);
        expect(result.content).toContain(`Successfully wrote ${filePath}`);
        expect(fileWriter.write).toHaveBeenCalledWith(expect.stringContaining(filePath), content);
    });

    it("should bypass confirmation if autoAcceptEdits is enabled", async () => {
        const filePath = "test.ts";
        const content = "new content";
        const toolCallId = "call1";
        const autoAcceptConfig = createMockConfigContainer({ autoAcceptEdits: true });
        
        tool = new WriteFileTool(workspaceProvider, fileReader, fileWriter, directoryCreator, pathResolver, eventBus, ignoreManager, autoAcceptConfig);

        const result = await tool.execute({ path: filePath, content }, undefined, toolCallId);

        expect(eventBus.emit).not.toHaveBeenCalledWith("agent:requestConfirmation", expect.anything());
        expect(fileWriter.write).toHaveBeenCalledWith(expect.stringContaining(filePath), content);
        expect(result.success).toBe(true);
    });

    describe("formatMessage", () => {
        it("should return a human-readable message for the write", () => {
            const message = tool.formatMessage({ path: "src/main.ts", content: "text" });
            expect(message).toBe("Writing file src/main.ts");
        });
    });
});
