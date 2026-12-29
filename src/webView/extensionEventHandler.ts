import { EXTENSION_EVENTS } from '../constants/protocol.js';
import type { InitialState, IStoredChatMessage, IWebviewApi, ProfileMetadata } from '../types.js';
import type { HistoryOverlay, ISessionSummary } from './historyOverlay.js';
import type { ProfileSelector } from './profileSelector.js';
import type { SettingsOverlay } from './settingsOverlay.js';

type ExtensionEventData =
    | { type: typeof EXTENSION_EVENTS.SESSIONS_LIST; sessions: ISessionSummary[] }
    | { type: typeof EXTENSION_EVENTS.CHAT_HISTORY_LOADED; history: IStoredChatMessage[] }
    | {
        type: typeof EXTENSION_EVENTS.UPDATE_PROFILE_METADATA;
        metadata: ProfileMetadata[];
        profiles?: string[];
        activeProfile?: string;
      };

/**
 * Handles extension events that update overlays, history, and profile state.
 */
export class ExtensionEventHandler {
    constructor(
        private readonly vscodeApi: IWebviewApi,
        private readonly initialState: InitialState,
        private readonly settingsOverlay: SettingsOverlay,
        private readonly historyOverlay: HistoryOverlay,
        private readonly profileSelector: ProfileSelector,
        private readonly loadHistory: (history: IStoredChatMessage[]) => void
    ) {}

    /**
     * Handles an event when it belongs to this handler.
     * @returns true when the event was handled, false otherwise.
     */
    handleEvent(eventData: ExtensionEventData): boolean {
        if (eventData.type === EXTENSION_EVENTS.SESSIONS_LIST) {
            this.historyOverlay.render(this.vscodeApi, eventData.sessions);
            return true;
        }
        if (eventData.type === EXTENSION_EVENTS.CHAT_HISTORY_LOADED) {
            this.scheduleHistoryLoad(eventData.history);
            return true;
        }
        if (eventData.type === EXTENSION_EVENTS.UPDATE_PROFILE_METADATA) {
            this.updateProfileMetadata(eventData);
            return true;
        }
        return false;
    }

    private scheduleHistoryLoad(history: IStoredChatMessage[]) {
        // Yield control to the browser to allow it to paint the visible loading overlay.
        // Since loadHistory blocks the main thread during rendering, yielding ensures
        // the user sees the spinner while rendering is in progress.
        setTimeout(() => {
            this.loadHistory(history);
            // Hide loading spinner
            const loadingOverlay = document.getElementById('loadingOverlay');
            if (loadingOverlay) {
                loadingOverlay.classList.remove('visible');
            }
        }, 50);
    }

    private updateProfileMetadata(eventData: {
        metadata: ProfileMetadata[];
        profiles?: string[];
        activeProfile?: string;
    }) {
        this.initialState.profileMetadata = eventData.metadata;
        if (eventData.profiles) {
            this.initialState.chatProfileIds = eventData.profiles;
        }
        if (eventData.activeProfile) {
            this.initialState.activeChatProfileId = eventData.activeProfile;
        }

        try {
            this.settingsOverlay.render(this.vscodeApi, this.initialState);
            // Update dropdown if full profile list is provided
            if (eventData.profiles && eventData.activeProfile) {
                this.profileSelector.render(eventData.profiles, eventData.activeProfile, eventData.metadata);
            }
        } catch (e) { }
    }
}
