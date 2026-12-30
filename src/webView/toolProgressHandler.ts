import { EXTENSION_EVENTS } from '../constants/protocol.js';
import type { IChatManagerActions } from '../types.js';
import { AssistantMessage } from './assistantMessage.js';

type ToolProgressEventData =
    | { type: typeof EXTENSION_EVENTS.TOOL_START; toolCallId: string }
    | { type: typeof EXTENSION_EVENTS.TOOL_STARTED; toolCallId: string }
    | { type: typeof EXTENSION_EVENTS.TOOL_OUTPUT; toolCallId: string }
    | { type: typeof EXTENSION_EVENTS.TOOL_END; toolCallId: string }
    | { type: typeof EXTENSION_EVENTS.REQUEST_CONFIRMATION; toolCallId: string };

/**
 * Handles assistant tool progress events: tool lifecycle updates and confirmations.
 */
export class ToolProgressHandler {
    constructor(
        private readonly chatContainer: HTMLElement,
        private readonly chatActions: IChatManagerActions,
        private readonly getCurrentAssistantMessage: () => AssistantMessage | null,
        private readonly setCurrentAssistantMessage: (message: AssistantMessage | null) => void
    ) {}

    /**
     * Handles an event when it belongs to this handler.
     * @returns true when the event was handled, false otherwise.
     */
    handleEvent(eventData: ToolProgressEventData): boolean {
        if (eventData.type === EXTENSION_EVENTS.TOOL_START) {
            this.ensureStreamingAssistantMessage().addToolCall(eventData);
            this.chatActions.scrollToBottom();
            return true;
        }
        if (eventData.type === EXTENSION_EVENTS.TOOL_STARTED) {
            // Trigger the spinner when the backend confirms the tool has officially started executing.
            const toolSegment = this.getCurrentAssistantMessage()?.getToolCall(eventData.toolCallId);
            if (toolSegment) {
                toolSegment.startSpinner();
            }
            return true;
        }
        if (eventData.type === EXTENSION_EVENTS.TOOL_OUTPUT) {
            const message = this.getCurrentAssistantMessage();
            if (message) {
                message.appendToolOutput(eventData);
                this.chatActions.scrollToBottom();
            }
            return true;
        }
        if (eventData.type === EXTENSION_EVENTS.TOOL_END) {
            const message = this.getCurrentAssistantMessage();
            if (message) {
                message.updateToolCall(eventData);
                this.chatActions.scrollToBottom();
            }
            return true;
        }
        if (eventData.type === EXTENSION_EVENTS.REQUEST_CONFIRMATION) {
            this.ensureStreamingAssistantMessage().addConfirmation(eventData);
            this.chatActions.scrollToBottom();
            return true;
        }
        return false;
    }

    private ensureStreamingAssistantMessage(): AssistantMessage {
        let message = this.getCurrentAssistantMessage();
        if (!message || !message.isStreaming) {
            message = new AssistantMessage(this.chatActions, this.chatContainer);
            this.setCurrentAssistantMessage(message);
        }
        return message;
    }
}
