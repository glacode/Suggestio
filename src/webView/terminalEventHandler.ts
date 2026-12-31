import { EXTENSION_EVENTS } from '../constants/protocol.js';
import type { AssistantMessage } from './assistantMessage.js';

type TerminalEventData = {
    type?: string;
};

/**
 * Handles assistant terminal events.
 */
export class TerminalEventHandler {
    constructor(
        private readonly removeNotification: () => void,
        private readonly getCurrentAssistantMessage: () => AssistantMessage | null,
        private readonly enableInput: () => void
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
}
