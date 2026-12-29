import { EXTENSION_EVENTS } from '../constants/protocol.js';
import type { IChatManagerActions } from '../types.js';
import { AssistantMessage } from './assistantMessage.js';

// These are provided by the environment (main.ts)
declare const window: Window & {
    renderMarkdown: (text: string) => string;
};

type AssistantStreamingEventData =
    | { type: typeof EXTENSION_EVENTS.NOTIFICATION; text: string | null }
    | { type: typeof EXTENSION_EVENTS.TOKENS; text: string; tokenType: string };

/**
 * Handles assistant streaming events: in-chat notifications and streamed tokens.
 */
export class AssistantStreamingHandler {
    private currentNotification: HTMLElement | null = null;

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
    handleEvent(eventData: AssistantStreamingEventData): boolean {
        if (eventData.type === EXTENSION_EVENTS.NOTIFICATION) {
            // text === null means hide notification
            if (eventData.text === null) {
                this.removeNotification();
            } else {
                this.showNotification(eventData.text);
            }
            return true;
        }
        if (eventData.type === EXTENSION_EVENTS.TOKENS) {
            let message = this.getCurrentAssistantMessage();
            if (!message || !message.isStreaming) {
                message = new AssistantMessage(this.chatActions, this.chatContainer);
                this.setCurrentAssistantMessage(message);
            }
            message.appendToken(eventData.text, eventData.tokenType);

            // Auto-scroll to bottom to keep the streaming token in view.
            this.chatActions.scrollToBottom();
            return true;
        }
        return false;
    }

    removeNotification() {
        if (this.currentNotification) {
            this.currentNotification.remove();
            this.currentNotification = null;
        }
    }

    private showNotification(text: string) {
        this.removeNotification(); // Remove any existing notification
        const notification = document.createElement('div');
        notification.className = 'message notification';
        const content = document.createElement('div');
        content.className = 'message-content';
        content.innerHTML = window.renderMarkdown(text);
        notification.appendChild(content);
        this.chatContainer.appendChild(notification);
        notification.scrollIntoView();
        this.currentNotification = notification;
    }
}
