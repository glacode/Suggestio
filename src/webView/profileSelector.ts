import { WEBVIEW_COMMANDS } from '../constants/protocol.js';
import type { IWebviewApi, ProfileMetadata } from '../types.js';

/**
 * Owns the model-selector dropdown: element lookup with fail-fast guards,
 * rendering of the profile options, and outside-click-to-close behavior.
 */
export class ProfileSelector {
    // Stored as a named field so dispose() can detach exactly what
    // init() attached.
    private readonly handleDocumentClick = (e: Event) => {
        // Re-queried on every event: the id is unique and the element is
        // never recreated, so both lookups resolve to the same node; only
        // its classes are ever toggled.
        const modelSelector = document.getElementById('modelSelector');
        // Defensive: init() already throws when the element is missing,
        // so this early return is unreachable in practice.
        if (!modelSelector) {
            return;
        }
        const dropdownContent = modelSelector.querySelector('.dropdown-content');
        if (dropdownContent instanceof HTMLElement && e.target instanceof Node && !modelSelector.contains(e.target)) {
            dropdownContent.classList.remove('show');
        }
    };

    constructor(
        private vscode: IWebviewApi,
        private readonly openSettings: () => void
    ) {}

    init() {
        const modelSelector = document.getElementById('modelSelector');
        if (!modelSelector) {
            throw new Error('Model selector not found');
        }

        const dropdownLabel = modelSelector.querySelector('.dropdown-label');

        if (!(dropdownLabel instanceof HTMLElement)) {
            throw new Error('Dropdown elements not found');
        }

        dropdownLabel.addEventListener('click', () => {
            const dropdownContent = modelSelector.querySelector('.dropdown-content');
            if (dropdownContent instanceof HTMLElement) {
                dropdownContent.classList.toggle('show');
            }
        });

        // Attach outside-click-to-close via the named handler above.
        document.addEventListener('click', this.handleDocumentClick);
    }

    render(chatProfileIds: string[], activeChatProfileId: string, profileMetadata: ProfileMetadata[]) {
        const modelSelector = document.getElementById('modelSelector');
        const dropdownContent = modelSelector?.querySelector('.dropdown-content');
        const chatProfileLabel = modelSelector?.querySelector('.chat-profile-label');

        if (!(dropdownContent instanceof HTMLElement) || !(chatProfileLabel instanceof HTMLElement)) {
            return;
        }

        chatProfileLabel.textContent = activeChatProfileId;
        chatProfileLabel.setAttribute('title', activeChatProfileId);
        dropdownContent.innerHTML = '';

        const metadataById = new Map(profileMetadata.map(metadata => [metadata.id, metadata]));
        const originForProfile = (profileId: string) => metadataById.get(profileId)?.origin ?? 'bundled';
        const yourProfileIds = chatProfileIds
            .filter(profileId => originForProfile(profileId) !== 'bundled')
            .sort((firstId, secondId) => firstId.localeCompare(secondId));
        const bundledProfileIds = chatProfileIds.filter(profileId => originForProfile(profileId) === 'bundled');
        const noKeyProfiles = bundledProfileIds.filter(profileId => metadataById.get(profileId)?.needsApiKey === false);
        const withKeyProfiles = bundledProfileIds.filter(profileId => metadataById.get(profileId)?.needsApiKey !== false);

        this.appendSection(dropdownContent, chatProfileLabel, 'Your Profiles', yourProfileIds, activeChatProfileId);
        this.appendSection(dropdownContent, chatProfileLabel, 'Free no API Key', noKeyProfiles, activeChatProfileId);
        this.appendSection(dropdownContent, chatProfileLabel, 'Free with API Key', withKeyProfiles, activeChatProfileId);
        this.appendManageModels(dropdownContent);
    }

    private appendSection(
        dropdownContent: HTMLElement,
        chatProfileLabel: HTMLElement,
        title: string,
        profileIds: string[],
        activeChatProfileId: string
    ): void {
        if (profileIds.length === 0) {
            return;
        }

        const header = document.createElement('div');
        header.className = 'dropdown-section-header';
        header.textContent = title;
        dropdownContent.appendChild(header);

        profileIds.forEach(profileId => {
            dropdownContent.appendChild(this.createProfileOption(dropdownContent, chatProfileLabel, profileId, activeChatProfileId));
        });
    }

    private createProfileOption(
        dropdownContent: HTMLElement,
        chatProfileLabel: HTMLElement,
        profileId: string,
        activeChatProfileId: string
    ): HTMLAnchorElement {
        const option = document.createElement('a');
        option.href = '#';
        option.textContent = profileId;
        option.title = profileId;
        if (profileId === activeChatProfileId) {
            option.classList.add('active-chat-profile');
        }
        option.addEventListener('click', (e) => {
            e.preventDefault();
            chatProfileLabel.textContent = profileId;
            chatProfileLabel.setAttribute('title', profileId);
            dropdownContent.querySelectorAll('a').forEach(anchor => {
                anchor.classList.remove('active-chat-profile');
            });
            option.classList.add('active-chat-profile');
            dropdownContent.classList.remove('show');
            this.vscode.postMessage({
                command: WEBVIEW_COMMANDS.CHAT_PROFILE_CHANGED,
                model: profileId
            });
        });
        return option;
    }

    private appendManageModels(dropdownContent: HTMLElement): void {
        const divider = document.createElement('div');
        divider.className = 'dropdown-divider';
        dropdownContent.appendChild(divider);

        const manageOption = document.createElement('a');
        manageOption.href = '#';
        manageOption.textContent = 'Manage Models...';
        manageOption.className = 'manage-profiles-item';
        manageOption.addEventListener('click', (e) => {
            e.preventDefault();
            dropdownContent.classList.remove('show');
            this.openSettings();
        });
        dropdownContent.appendChild(manageOption);
    }

    dispose() {
        document.removeEventListener('click', this.handleDocumentClick);
    }
}
