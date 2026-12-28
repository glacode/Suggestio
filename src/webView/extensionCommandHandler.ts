import { EXTENSION_COMMANDS, WEBVIEW_COMMANDS } from '../constants/protocol.js';
import type { IWebviewApi, InitialState } from '../types.js';
import type { HistoryOverlay } from './historyOverlay.js';
import type { SettingsOverlay } from './settingsOverlay.js';

/**
 * Handles UI commands initiated by the extension, such as starting a new chat
 * or toggling the settings and history overlays.
 */
export class ExtensionCommandHandler {
    constructor(
        private readonly vscodeApi: IWebviewApi,
        private readonly initialState: InitialState,
        private readonly settingsOverlay: SettingsOverlay,
        private readonly historyOverlay: HistoryOverlay,
        private readonly newChat: () => void
    ) {}

    /**
     * Handles a command when it belongs to this handler.
     * @returns true when the command was handled, false otherwise.
     */
    handleCommand(command: string | undefined): boolean {
        if (command === EXTENSION_COMMANDS.NEW_CHAT) {
            this.newChat();
            return true;
        }
        if (command === EXTENSION_COMMANDS.OPEN_SETTINGS) {
            this.openSettings();
            return true;
        }
        if (command === EXTENSION_COMMANDS.OPEN_HISTORY) {
            this.toggleHistoryOverlay();
            return true;
        }
        return false;
    }

    /**
     * Toggles the settings overlay, rendering it before showing it.
     */
    openSettings() {
        if (this.settingsOverlay.isVisible()) {
            this.settingsOverlay.hide();
            return;
        }

        // Populate overlay with profile settings then show it
        try {
            this.settingsOverlay.render(this.vscodeApi, this.initialState);
        } catch (e) { }
        this.settingsOverlay.show();
        this.historyOverlay.hide();
    }

    private toggleHistoryOverlay() {
        if (this.historyOverlay.isVisible()) {
            this.historyOverlay.hide();
            return;
        }

        this.vscodeApi.postMessage({ command: WEBVIEW_COMMANDS.GET_SESSIONS });
        this.historyOverlay.show();
        this.settingsOverlay.hide();
    }
}
