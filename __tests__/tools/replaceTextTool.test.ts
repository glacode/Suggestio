import { describe, it, expect, jest, beforeEach } from "@jest/globals";
import { ReplaceTextTool } from "../../src/tools/replaceTextTool.js";
import { IWorkspaceProvider, IPathResolver, IFileContentReader, IFileContentWriter, IEventBus, IIgnoreManager, IUserConfirmationPayload } from "../../src/types.js";
import { AGENT_MESSAGES } from "../../src/constants/messages.js";
import { createMockPathResolver, createMockFileContentReader, createMockWorkspaceProvider, createMockEventBus, createMockIgnoreManager, createMockFileContentWriter, createMockConfigContainer } from "../testUtils.js";

describe("ReplaceTextTool", () => {
    let tool: ReplaceTextTool;
    let workspaceProvider: jest.Mocked<IWorkspaceProvider>;
    let fileReader: jest.Mocked<IFileContentReader>;
    let fileWriter: jest.Mocked<IFileContentWriter>;
    let pathResolver: jest.Mocked<IPathResolver>;
    let eventBus: jest.Mocked<IEventBus>;
    let ignoreManager: jest.Mocked<IIgnoreManager>;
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

        const mockConfigContainer = createMockConfigContainer();
        tool = new ReplaceTextTool(workspaceProvider, fileReader, fileWriter, pathResolver, eventBus, ignoreManager, mockConfigContainer);
    });

    it("should have the correct definition", () => {
        expect(tool.definition.name).toBe("replace_text");
        expect(tool.definition.description).toContain("Replace a specific block of text");
    });

    it("should successfully replace a unique string", async () => {
        const filePath = "test.ts";
        const oldContent = "line1\nline2\nline3";
        const oldString = "line2";
        const newString = "line2-replaced";
        const expectedNewContent = "line1\nline2-replaced\nline3";
        const toolCallId = "call1";

        fileReader.read.mockReturnValue(oldContent);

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

        const result = await tool.execute({ path: filePath, old_string: oldString, new_string: newString }, undefined, toolCallId);

        expect(result.success).toBe(true);
        expect(fileWriter.write).toHaveBeenCalledWith(expect.stringContaining(filePath), expectedNewContent);
        expect(eventBus.emit).toHaveBeenCalledWith("agent:requestConfirmation", expect.objectContaining({
            diffData: {
                oldContent,
                newContent: expectedNewContent,
                filePath
            }
        }));
    });

    it("should proceed if user chooses 'always-allow-edit'", async () => {
        const filePath = "test.ts";
        const oldContent = "line1\nline2\nline3";
        const oldString = "line2";
        const newString = "line2-replaced";
        const expectedNewContent = "line1\nline2-replaced\nline3";
        const toolCallId = "call1";

        fileReader.read.mockReturnValue(oldContent);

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

        const result = await tool.execute({ path: filePath, old_string: oldString, new_string: newString }, undefined, toolCallId);

        expect(result.success).toBe(true);
        expect(fileWriter.write).toHaveBeenCalledWith(expect.stringContaining(filePath), expectedNewContent);
    });

    it("should return an error when the user denies the replacement", async () => {
        const filePath = "test.ts";
        const oldContent = "line1\nline2\nline3";
        const oldString = "line2";
        const newString = "line2-replaced";
        const toolCallId = "call1";

        fileReader.read.mockReturnValue(oldContent);

        // Capture the callback registered by the tool so we can trigger it later
        let userResponseCallback: (payload: IUserConfirmationPayload) => void;
        eventBus.on.mockImplementation((event: string, cb: any) => {
            if (event === "user:confirmationResponse") {
                userResponseCallback = cb;
            }
            return { dispose: () => { } };
        });

        // When the tool emits 'agent:requestConfirmation', we simulate the user clicking 'Deny'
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

        const result = await tool.execute({ path: filePath, old_string: oldString, new_string: newString }, undefined, toolCallId);

        expect(result.success).toBe(false);
        expect(result.content).toBe("Error: User denied permission to replace text in test.ts.");
        expect(fileWriter.write).not.toHaveBeenCalled();
    });

    it("should return error if old_string is not found", async () => {
        const filePath = "test.ts";
        const oldContent = "line1\nline2\nline3";
        const oldString = "non-existent";

        fileReader.read.mockReturnValue(oldContent);

        const result = await tool.execute({ path: filePath, old_string: oldString, new_string: "new" });

        expect(result.success).toBe(false);
        expect(result.content).toContain("old_string was not found");
        expect(fileWriter.write).not.toHaveBeenCalled();
    });

    it("should return error if old_string is ambiguous", async () => {
        const filePath = "test.ts";
        const oldContent = "line1\nline2\nline2\nline3";
        const oldString = "line2";

        fileReader.read.mockReturnValue(oldContent);

        const result = await tool.execute({ path: filePath, old_string: oldString, new_string: "new" });

        expect(result.success).toBe(false);
        expect(result.content).toContain("Multiple occurrences of old_string found");
        expect(fileWriter.write).not.toHaveBeenCalled();
    });

    it("should return error if file cannot be read", async () => {
        const filePath = "test.ts";
        fileReader.read.mockReturnValue(undefined);

        const result = await tool.execute({ path: filePath, old_string: "old", new_string: "new" });

        expect(result.success).toBe(false);
        expect(result.content).toContain("Could not read file");
    });

    it("should return an error when the read operation throws", async () => {
        fileReader.read.mockImplementation(() => {
            throw new Error("read boom");
        });

        const result = await tool.execute({ path: "test.ts", old_string: "old", new_string: "new" });

        expect(result.success).toBe(false);
        expect(result.content).toBe("Error reading file test.ts: read boom");
        expect(fileWriter.write).not.toHaveBeenCalled();
    });

    it("should return error if path is outside workspace", async () => {
        workspaceProvider.rootPath.mockReturnValue(mockRootPath);
        const result = await tool.execute({ path: "../test.ts", old_string: "old", new_string: "new" });
        expect(result.success).toBe(false);
        expect(result.content).toBe(AGENT_MESSAGES.ERROR_PATH_OUTSIDE_WORKSPACE);
    });

    it("should return error if path resolves to a sibling directory sharing the workspace root prefix", async () => {
        const result = await tool.execute({ path: "../root-evil/file.ts", old_string: "old", new_string: "new" });
        expect(result.success).toBe(false);
        expect(result.content).toBe(AGENT_MESSAGES.ERROR_PATH_OUTSIDE_WORKSPACE);
    });

    it("should reject an absolute path before reading or writing, even when it points inside the workspace", async () => {
        const result = await tool.execute({ path: `${mockRootPath}/test.ts`, old_string: "old", new_string: "new" });
        expect(result.success).toBe(false);
        expect(result.content).toBe(AGENT_MESSAGES.ERROR_ABSOLUTE_PATH_NOT_SUPPORTED);
        expect(fileReader.read).not.toHaveBeenCalled();
        expect(fileWriter.write).not.toHaveBeenCalled();
    });

    it("should reject an absolute path outside the workspace with the absolute-path reason", async () => {
        const result = await tool.execute({ path: "/etc/passwd", old_string: "old", new_string: "new" });
        expect(result.success).toBe(false);
        expect(result.content).toBe(AGENT_MESSAGES.ERROR_ABSOLUTE_PATH_NOT_SUPPORTED);
        expect(fileReader.read).not.toHaveBeenCalled();
        expect(fileWriter.write).not.toHaveBeenCalled();
    });

    it("should return error if path is ignored", async () => {
        ignoreManager.shouldIgnore.mockResolvedValue(true);
        const result = await tool.execute({ path: "test.ts", old_string: "old", new_string: "new" });
        expect(result.success).toBe(false);
        expect(result.content).toBe(AGENT_MESSAGES.ERROR_PATH_IGNORED("test.ts"));
    });

    it("should bypass confirmation if autoAcceptEdits is enabled", async () => {
        const filePath = "test.ts";
        const oldContent = "line1\nline2\nline3";
        const oldString = "line2";
        const newString = "line2-replaced";
        const expectedNewContent = "line1\nline2-replaced\nline3";
        const toolCallId = "call1";
        const autoAcceptConfig = createMockConfigContainer({ autoAcceptEdits: true });

        fileReader.read.mockReturnValue(oldContent);

        tool = new ReplaceTextTool(workspaceProvider, fileReader, fileWriter, pathResolver, eventBus, ignoreManager, autoAcceptConfig);

        const result = await tool.execute({ path: filePath, old_string: oldString, new_string: newString }, undefined, toolCallId);

        expect(eventBus.emit).not.toHaveBeenCalledWith("agent:requestConfirmation", expect.anything());
        expect(fileWriter.write).toHaveBeenCalledWith(expect.stringContaining(filePath), expectedNewContent);
        expect(result.success).toBe(true);
    });

    it("should return an error when the write operation throws", async () => {
        const filePath = "test.ts";
        const oldContent = "line1\nline2\nline3";

        fileReader.read.mockReturnValue(oldContent);
        fileWriter.write.mockImplementation(() => {
            throw new Error("write boom");
        });

        const result = await tool.execute({ path: filePath, old_string: "line2", new_string: "line2-replaced" });

        expect(result.success).toBe(false);
        expect(result.content).toBe("Error writing to file: write boom");
    });

    describe("formatMessage", () => {
        it("should return a human-readable message for the replace", () => {
            const message = tool.formatMessage({ path: "src/main.ts", old_string: "old", new_string: "new" });
            expect(message).toBe("Replacing text in src/main.ts");
        });
    });
});
