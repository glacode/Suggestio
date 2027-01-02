import { EXTENSION_EVENTS } from '../constants/protocol.js';
import type { AssistantMessage } from './assistantMessage.js';

type TerminalEventData = {
    type?: string;
    text: string;
};

/**
 * Handles assistant terminal events.
 */
export class TerminalEventHandler {
    constructor(
        private readonly removeNotification: () => void,
        private readonly getCurrentAssistantMessage: () => AssistantMessage | null,
        private readonly enableInput: () => void,
        private readonly appendStaticAssistantMessage: (text: string) => void,
        private readonly scrollToBottom: (force?: boolean) => void
    ) {}

    /**
     * Handles an event when it belongs to this handler.
     * @returns true when the event was handled, false otherwise.
     */
    handleEvent(eventData: TerminalEventData): boolean {
        if (eventData.type === EXTENSION_EVENTS.COMPLETION) {
            this.handleCompletion();
            return true;
        }
        if (eventData.type === EXTENSION_EVENTS.ERROR) {
            this.handleError(eventData.text);
            return true;
        }
        if (eventData.type === EXTENSION_EVENTS.HALTED) {
            this.handleHalted(eventData.text);
            return true;
        }
        return false;
    }

    private handleCompletion() {
        this.removeNotification();
        const message = this.getCurrentAssistantMessage();
        if (message) {
            message.finish();
        }
        this.enableInput();
    }

    private handleError(text: string) {
        // Hide loading spinner on error
        const loadingOverlay = document.getElementById('loadingOverlay');
        if (loadingOverlay) {
            loadingOverlay.classList.remove('visible');
        }
        this.removeNotification();
        this.enableInput();
        const message = this.getCurrentAssistantMessage();
        if (message) {
            message.showError(text);
        } else {
            this.appendStaticAssistantMessage(text);
        }
        this.scrollToBottom(true);
    }

    private handleHalted(text: string) {
        this.removeNotification();
        this.enableInput();
        const message = this.getCurrentAssistantMessage();
        if (message) {
            message.showHalted(text);
        } else {
            this.appendStaticAssistantMessage(text);
        }
        this.scrollToBottom(true);
    }
}
