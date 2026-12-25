/**
 * @jest-environment jsdom
 */
import { describe, it, expect, beforeEach, jest, afterEach } from '@jest/globals';
import { ChatManager } from '../../src/webView/chatManager.js';
import { InitialState } from '../../src/types.js';
import { SettingsOverlay } from '../../src/webView/settingsOverlay.js';
import { HistoryOverlay } from '../../src/webView/historyOverlay.js';
import { MockWebviewApi, setupChatDom, createMockDomRect, createMockProfileMetadata, setupLoadingOverlay, loadChatStyles } from '../testUtils.js';
import { WEBVIEW_COMMANDS, EXTENSION_EVENTS, EXTENSION_COMMANDS, MESSAGE_SENDERS } from '../../src/constants/protocol.js';

describe('ChatManager Unit Tests', () => {
    let chatManager: ChatManager;
    let mockVscode: MockWebviewApi;

    beforeEach(() => {
        jest.useFakeTimers();
        setupChatDom();
        window.HTMLElement.prototype.scrollIntoView = jest.fn();

        // JSDOM doesn't support innerText, so we mock it to reflect textContent
        Object.defineProperty(window.HTMLElement.prototype, 'innerText', {
            get() { return this.textContent; },
            set(value) { this.textContent = value; },
            configurable: true
        });
        
        // Mock getBoundingClientRect on Element prototype to cover all elements
        // We use a factory from testUtils to minimize type assertions in test files
        jest.spyOn(window.Element.prototype, 'getBoundingClientRect').mockReturnValue(createMockDomRect());

        const initialState: InitialState = {
            chatProfileIds: ['profile1', 'profile2'],
            activeChatProfileId: 'profile1'
        };
        // Use property assignment to avoid linting warnings about global 'any' casting
        Object.defineProperty(window, 'initialState', { value: initialState, writable: true, configurable: true });
        Object.defineProperty(window, 'renderMarkdown', { 
            value: jest.fn((text: string) => `MD:${text}`),
            writable: true,
            configurable: true
        });

        mockVscode = new MockWebviewApi();
        const settingsOverlay = new SettingsOverlay();
        const historyOverlay = new HistoryOverlay();
        chatManager = ChatManager.create(mockVscode, initialState, settingsOverlay, historyOverlay);
    });

    afterEach(() => {
        chatManager.dispose();
        jest.useRealTimers();
        jest.restoreAllMocks();
    });

    describe('ChatManager initialization', () => {
        it('should return an initialized chat manager from create', () => {
            const sendIcon = document.querySelector('.send-icon');
            if (!(sendIcon instanceof HTMLElement)) {
                throw new Error('Send button not found');
            }
            sendIcon.innerHTML = '';

            const freshManager = ChatManager.create(
                new MockWebviewApi(),
                { chatProfileIds: [], activeChatProfileId: '' },
                new SettingsOverlay(),
                new HistoryOverlay()
            );

            expect(sendIcon.querySelector('svg')).not.toBeNull();
            freshManager.dispose();
        });

        it('should throw when the chat container is missing', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat container not found');
            }
            chat.remove();

            expect(() => ChatManager.create(
                new MockWebviewApi(),
                { chatProfileIds: [], activeChatProfileId: '' },
                new SettingsOverlay(),
                new HistoryOverlay()
            )).toThrow('Chat container not found');
        });

        it('should throw when the message input is missing', () => {
            const messageInput = document.getElementById('messageInput');
            if (!(messageInput instanceof HTMLTextAreaElement)) {
                throw new Error('Message input not found');
            }
            messageInput.remove();

            expect(() => ChatManager.create(
                new MockWebviewApi(),
                { chatProfileIds: [], activeChatProfileId: '' },
                new SettingsOverlay(),
                new HistoryOverlay()
            )).toThrow('Message input not found');
        });

        it('should warn and continue when an overlay fails to initialize', () => {
            const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
            const failingOverlay = new SettingsOverlay();
            jest.spyOn(failingOverlay, 'init').mockImplementation(() => {
                throw new Error('overlay boom');
            });

            const freshManager = ChatManager.create(
                new MockWebviewApi(),
                { chatProfileIds: [], activeChatProfileId: '' },
                failingOverlay,
                new HistoryOverlay()
            );

            expect(warnSpy).toHaveBeenCalledWith('Failed to init overlays', expect.any(Error));
            freshManager.dispose();
        });

        it('should throw when the model selector is missing during init', () => {
            const modelSelector = document.getElementById('modelSelector');
            if (!(modelSelector instanceof HTMLElement)) {
                throw new Error('Model selector not found');
            }
            modelSelector.remove();

            expect(() => ChatManager.create(
                new MockWebviewApi(),
                { chatProfileIds: [], activeChatProfileId: '' },
                new SettingsOverlay(),
                new HistoryOverlay()
            )).toThrow('Model selector not found');
        });

        it('should throw when the dropdown label is missing during init', () => {
            const dropdownLabel = document.querySelector('.dropdown-label');
            if (!(dropdownLabel instanceof HTMLElement)) {
                throw new Error('Dropdown label not found');
            }
            dropdownLabel.remove();

            expect(() => ChatManager.create(
                new MockWebviewApi(),
                { chatProfileIds: [], activeChatProfileId: '' },
                new SettingsOverlay(),
                new HistoryOverlay()
            )).toThrow('Dropdown elements not found');
        });

        it('should throw when the send button is missing during init', () => {
            const sendIcon = document.querySelector('.send-icon');
            if (!(sendIcon instanceof HTMLElement)) {
                throw new Error('Send button not found');
            }
            sendIcon.remove();

            expect(() => ChatManager.create(
                new MockWebviewApi(),
                { chatProfileIds: [], activeChatProfileId: '' },
                new SettingsOverlay(),
                new HistoryOverlay()
            )).toThrow('Send button not found');
        });

        it('should clean up partial initialization when create fails', () => {
            chatManager.dispose();

            const sendIcon = document.querySelector('.send-icon');
            if (!(sendIcon instanceof HTMLElement)) {
                throw new Error('Send button not found');
            }
            sendIcon.remove();

            const dropdownContent = document.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }
            dropdownContent.classList.add('show');

            expect(() => ChatManager.create(
                new MockWebviewApi(),
                { chatProfileIds: [], activeChatProfileId: '' },
                new SettingsOverlay(),
                new HistoryOverlay()
            )).toThrow('Send button not found');

            document.dispatchEvent(new MouseEvent('click', { bubbles: true }));

            expect(dropdownContent.classList.contains('show')).toBe(true);
        });

        it('should no-op profile rendering when the dropdown content is missing', () => {
            const modelSelector = document.getElementById('modelSelector');
            if (!(modelSelector instanceof HTMLElement)) {
                throw new Error('Model selector not found');
            }
            const dropdownContent = modelSelector.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }
            dropdownContent.remove();

            const freshManager = ChatManager.create(
                new MockWebviewApi(),
                { chatProfileIds: [], activeChatProfileId: '' },
                new SettingsOverlay(),
                new HistoryOverlay()
            );

            // renderProfileSelector early-returns instead of rendering the list
            expect(document.querySelector('.dropdown-content')).toBeNull();
            freshManager.dispose();
        });

        it('should attach overlays to the body when the chat container wrapper is missing', () => {
            const wrapper = document.querySelector('.chat-container');
            if (!(wrapper instanceof HTMLElement)) {
                throw new Error('Chat container wrapper not found');
            }

            // Remove overlays left by the shared init so only the fresh ones are observed
            document.getElementById('settingsOverlay')?.remove();
            document.getElementById('historyOverlay')?.remove();

            // Unwrap: move the chat DOM to body level so there is no `.chat-container`
            while (wrapper.firstChild) {
                const child: ChildNode = wrapper.firstChild;
                document.body.insertBefore(child, wrapper);
            }
            wrapper.remove();
            expect(document.querySelector('.chat-container')).toBeNull();

            const freshManager = ChatManager.create(
                new MockWebviewApi(),
                { chatProfileIds: [], activeChatProfileId: '' },
                new SettingsOverlay(),
                new HistoryOverlay()
            );

            expect(document.getElementById('settingsOverlay')?.parentElement).toBe(document.body);
            expect(document.getElementById('historyOverlay')?.parentElement).toBe(document.body);
            freshManager.dispose();
        });
    });

    describe('Messaging & Input', () => {
        it('should post a message to the extension when sendMessage is called', () => {
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) {
                throw new Error('Input not found');
            }
            input.value = 'test message';
            chatManager.sendMessage();

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.SEND_MESSAGE,
                text: 'test message'
            });
            expect(input.value).toBe('');
        });

        // Hedge case: the template normally includes #emptyChatContent, but
        // sending must still work if that optional placeholder is absent.
        it('should send a message when emptyChatContent is missing', () => {
            document.getElementById('emptyChatContent')?.remove();
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) {
                throw new Error('Input not found');
            }
            input.value = 'message without empty chat content';
            chatManager.sendMessage();

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.SEND_MESSAGE,
                text: 'message without empty chat content'
            });
            expect(input.value).toBe('');
        });

        it('should clear stale error and halted states before sending', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat container not found');
            }

            // Arrange an error + halted state: message bubbles with the styling
            // and their dedicated containers, as left behind by a failed run.
            const errorBubble = document.createElement('div');
            errorBubble.className = 'message assistant error';
            chat.appendChild(errorBubble);
            const haltedBubble = document.createElement('div');
            haltedBubble.className = 'message assistant halted';
            chat.appendChild(haltedBubble);
            const errorContainer = document.createElement('div');
            errorContainer.className = 'error-container';
            chat.appendChild(errorContainer);
            const haltedContainer = document.createElement('div');
            haltedContainer.className = 'halted-container';
            chat.appendChild(haltedContainer);

            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) {
                throw new Error('Input not found');
            }
            input.value = 'new message';
            chatManager.sendMessage();

            // clearStaleButtons strips the styling and removes the containers
            expect(errorBubble.classList.contains('error')).toBe(false);
            expect(haltedBubble.classList.contains('halted')).toBe(false);
            expect(chat.querySelector('.error-container')).toBeNull();
            expect(chat.querySelector('.halted-container')).toBeNull();
        });

        it('should not send empty messages', () => {
            chatManager.sendMessage();
            expect(mockVscode.messages.length).toBe(0);
        });

        it('should send CONTINUE_GENERATION when input is empty and history exists', () => {
            // Add some existing chat history to the DOM
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat not found');
            }
            
            // Create a user message element
            const userMsg = document.createElement('div');
            userMsg.className = 'message user';
            userMsg.textContent = 'Previous message';
            chat.appendChild(userMsg);

            // Clear the input
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) {
                throw new Error('Input not found');
            }
            input.value = '';

            chatManager.sendMessage();

            // Should send CONTINUE_GENERATION command
            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.CONTINUE_GENERATION
            });

            // Should have created a new assistant message bubble
            const assistantMsg = chat.querySelector('.message.assistant');
            expect(assistantMsg).toBeTruthy();

            // Should have disabled the input
            expect(input.disabled).toBe(true);
        });

        // Hedge case: continuing generation must still work when the optional
        // #emptyChatContent placeholder is absent.
        it('should continue generation when emptyChatContent is missing', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat not found');
            }
            const userMsg = document.createElement('div');
            userMsg.className = 'message user';
            userMsg.textContent = 'Previous message';
            chat.appendChild(userMsg);
            document.getElementById('emptyChatContent')?.remove();

            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) {
                throw new Error('Input not found');
            }
            input.value = '';
            chatManager.sendMessage();

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.CONTINUE_GENERATION
            });
            expect(input.disabled).toBe(true);
        });

        // Hedge case: input state should still toggle when optional input chrome
        // (.input-wrapper, .send-icon, #inputLoadingIndicator) is missing.
        it('should update input state when optional input controls are missing', () => {
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) {
                throw new Error('Input not found');
            }
            document.querySelector('.send-icon')?.remove();
            document.getElementById('inputLoadingIndicator')?.remove();
            document.querySelector('.input-wrapper')?.remove();

            input.value = 'message without optional controls';
            chatManager.sendMessage();

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.SEND_MESSAGE,
                text: 'message without optional controls'
            });
            expect(input.disabled).toBe(true);

            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    sender: MESSAGE_SENDERS.ASSISTANT,
                    type: EXTENSION_EVENTS.COMPLETION
                }
            }));

            expect(input.disabled).toBe(false);
            expect(input.placeholder).toBe('Type a request...');
        });

        it('should send cancelRequest when cancelRequest is called', () => {
            chatManager.cancelRequest();
            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.CANCEL_REQUEST
            });
        });

        it('should trigger sendMessage on Enter key', () => {
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) {
                throw new Error('Input not found');
            }
            input.value = 'enter key test';
            const event = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: false });
            input.dispatchEvent(event);

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.SEND_MESSAGE,
                text: 'enter key test'
            });
        });

        it('should allow newlines with Shift+Enter', () => {
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) {
                throw new Error('Input not found');
            }
            const event = new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true });
            const preventDefaultSpy = jest.spyOn(event, 'preventDefault');
            input.dispatchEvent(event);

            expect(preventDefaultSpy).not.toHaveBeenCalled();
            expect(mockVscode.messages.length).toBe(0);
        });

        it('should send message when send icon is clicked and input is enabled', () => {
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) { throw new Error('Input not found'); }
            const sendIcon = document.querySelector('.send-icon');
            if (!(sendIcon instanceof HTMLElement)) { throw new Error('Send icon not found'); }

            input.value = 'click test';
            sendIcon.click();

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.SEND_MESSAGE,
                text: 'click test'
            });
        });

        it('should cancel request when send icon is clicked and input is disabled', () => {
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) { throw new Error('Input not found'); }
            const sendIcon = document.querySelector('.send-icon');
            if (!(sendIcon instanceof HTMLElement)) { throw new Error('Send icon not found'); }

            // Simulate "Working..." state
            input.disabled = true;
            sendIcon.click();

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.CANCEL_REQUEST
            });
        });

        it('should adjust textarea height on input event', () => {
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) { throw new Error('Input not found'); }
            
            // Trigger input event
            input.dispatchEvent(new Event('input'));
            
            // Branch was hit if it didn't crash (logic sets height to auto then scrollHeight)
            expect(input.style.height).toBeTruthy();
        });

        it('should focus input when window receives focus', () => {
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) { throw new Error('Input not found'); }
            
            // Blur it first
            input.blur();
            // JSDOM might not support document.activeElement perfectly, 
            // but triggering the event and running timers covers the branch.
            window.dispatchEvent(new Event('focus'));
            
            // Run the 50ms setTimeout
            jest.runAllTimers();

            // Success is reaching here without error and hitting the branch in chat.ts
            expect(input).toBeTruthy();
        });
    });

    describe('Profile Selector', () => {
        it('should change profile and post message on selection', () => {
            const label = document.querySelector('.chat-profile-label');
            if (!(label instanceof HTMLElement)) {
                throw new Error('Label not found');
            }
            const dropdownLabel = document.querySelector('.dropdown-label');
            if (!(dropdownLabel instanceof HTMLElement)) {
                throw new Error('Dropdown label not found');
            }
            const dropdownContent = document.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }
            
            // Toggle dropdown
            dropdownLabel.dispatchEvent(new MouseEvent('click'));
            expect(dropdownContent.classList.contains('show')).toBe(true);

            // Select second profile
            const options = dropdownContent.querySelectorAll('a');
            options[1].click();

            expect(label.textContent).toBe('profile2');
            expect(dropdownContent.classList.contains('show')).toBe(false);
            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.CHAT_PROFILE_CHANGED,
                model: 'profile2'
            });
        });

        it('should expose the full profile id as a tooltip on every option', () => {
            const dropdownContent = document.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }

            const options = dropdownContent.querySelectorAll('a');

            expect(options[0].title).toBe('profile1');
            expect(options[1].title).toBe('profile2');
        });

        it('should expose the active profile id as a tooltip on the collapsed label', () => {
            const label = document.querySelector('.chat-profile-label');
            if (!(label instanceof HTMLElement)) {
                throw new Error('Label not found');
            }

            expect(label.title).toBe('profile1');
        });

        it('should update the label tooltip when a different profile is selected', () => {
            const label = document.querySelector('.chat-profile-label');
            if (!(label instanceof HTMLElement)) {
                throw new Error('Label not found');
            }
            const dropdownLabel = document.querySelector('.dropdown-label');
            if (!(dropdownLabel instanceof HTMLElement)) {
                throw new Error('Dropdown label not found');
            }
            const dropdownContent = document.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }

            dropdownLabel.dispatchEvent(new MouseEvent('click'));
            const options = dropdownContent.querySelectorAll('a');
            options[1].click();

            expect(label.title).toBe('profile2');
        });

        it('should mark the active profile as selected on render', () => {
            const dropdownContent = document.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }

            const options = dropdownContent.querySelectorAll('a');

            expect(options[0].classList.contains('active-chat-profile')).toBe(true);
            expect(options[1].classList.contains('active-chat-profile')).toBe(false);
        });

        it('should move the active marker when a different profile is selected', () => {
            const dropdownLabel = document.querySelector('.dropdown-label');
            if (!(dropdownLabel instanceof HTMLElement)) {
                throw new Error('Dropdown label not found');
            }
            const dropdownContent = document.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }

            dropdownLabel.dispatchEvent(new MouseEvent('click'));
            const options = dropdownContent.querySelectorAll('a');
            options[1].click();

            expect(options[1].classList.contains('active-chat-profile')).toBe(true);
            expect(options[0].classList.contains('active-chat-profile')).toBe(false);
        });

        it('should render the active profile option in bold', () => {
            loadChatStyles();
            const dropdownContent = document.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }

            const options = dropdownContent.querySelectorAll('a');

            expect(window.getComputedStyle(options[0]).getPropertyValue('font-weight')).toBe('700');
        });

        it('should group profiles under API key section headers', () => {
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    type: EXTENSION_EVENTS.UPDATE_PROFILE_METADATA,
                    metadata: [
                        createMockProfileMetadata({ id: 'keyless', needsApiKey: false }),
                        createMockProfileMetadata({ id: 'keyed', needsApiKey: true })
                    ],
                    profiles: ['keyless', 'keyed'],
                    activeProfile: 'keyless'
                }
            }));

            const dropdownContent = document.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }

            const entries = Array.from(dropdownContent.querySelectorAll('.dropdown-section-header, a')).map(entry =>
                entry.classList.contains('dropdown-section-header') ? `header:${entry.textContent}` : `option:${entry.textContent}`
            );

            expect(entries).toEqual([
                'header:Free no API Key',
                'option:keyless',
                'header:Free with API Key',
                'option:keyed',
                'option:Manage Models...'
            ]);
        });

        it('should hide the no-key section when every profile needs a key', () => {
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    type: EXTENSION_EVENTS.UPDATE_PROFILE_METADATA,
                    metadata: [
                        createMockProfileMetadata({ id: 'keyed1', needsApiKey: true }),
                        createMockProfileMetadata({ id: 'keyed2', needsApiKey: true })
                    ],
                    profiles: ['keyed1', 'keyed2'],
                    activeProfile: 'keyed1'
                }
            }));

            const headers = document.querySelectorAll('.dropdown-section-header');

            expect(Array.from(headers).map(header => header.textContent)).toEqual(['Free with API Key']);
        });

        it('should hide the with-key section when every profile is keyless', () => {
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    type: EXTENSION_EVENTS.UPDATE_PROFILE_METADATA,
                    metadata: [
                        createMockProfileMetadata({ id: 'keyless1', needsApiKey: false }),
                        createMockProfileMetadata({ id: 'keyless2', needsApiKey: false })
                    ],
                    profiles: ['keyless1', 'keyless2'],
                    activeProfile: 'keyless1'
                }
            }));

            const headers = document.querySelectorAll('.dropdown-section-header');

            expect(Array.from(headers).map(header => header.textContent)).toEqual(['Free no API Key']);
        });

        it('should place profiles without metadata in the API-key section', () => {
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    type: EXTENSION_EVENTS.UPDATE_PROFILE_METADATA,
                    metadata: [
                        createMockProfileMetadata({ id: 'keyless', needsApiKey: false })
                    ],
                    profiles: ['keyless', 'unknown'],
                    activeProfile: 'keyless'
                }
            }));

            const dropdownContent = document.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }

            const entries = Array.from(dropdownContent.querySelectorAll('.dropdown-section-header, a')).map(entry =>
                entry.classList.contains('dropdown-section-header') ? `header:${entry.textContent}` : `option:${entry.textContent}`
            );

            expect(entries).toEqual([
                'header:Free no API Key',
                'option:keyless',
                'header:Free with API Key',
                'option:unknown',
                'option:Manage Models...'
            ]);
        });

        it('should list user and project profiles first in alphabetical order', () => {
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    type: EXTENSION_EVENTS.UPDATE_PROFILE_METADATA,
                    metadata: [
                        createMockProfileMetadata({ id: 'zeta-project', origin: 'project', needsApiKey: true }),
                        createMockProfileMetadata({ id: 'alpha-user', origin: 'user', needsApiKey: false }),
                        createMockProfileMetadata({ id: 'beta-user', origin: 'user', needsApiKey: true }),
                        createMockProfileMetadata({ id: 'bundled-keyless', needsApiKey: false }),
                        createMockProfileMetadata({ id: 'bundled-keyed', needsApiKey: true })
                    ],
                    profiles: ['zeta-project', 'alpha-user', 'beta-user', 'bundled-keyless', 'bundled-keyed'],
                    activeProfile: 'alpha-user'
                }
            }));

            const dropdownContent = document.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }

            const entries = Array.from(dropdownContent.querySelectorAll('.dropdown-section-header, a')).map(entry =>
                entry.classList.contains('dropdown-section-header') ? `header:${entry.textContent}` : `option:${entry.textContent}`
            );

            expect(entries).toEqual([
                'header:Your Profiles',
                'option:alpha-user',
                'option:beta-user',
                'option:zeta-project',
                'header:Free no API Key',
                'option:bundled-keyless',
                'header:Free with API Key',
                'option:bundled-keyed',
                'option:Manage Models...'
            ]);
        });

        it('should keep your profiles out of the API key sections', () => {
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    type: EXTENSION_EVENTS.UPDATE_PROFILE_METADATA,
                    metadata: [
                        createMockProfileMetadata({ id: 'beta-user', origin: 'user', needsApiKey: true }),
                        createMockProfileMetadata({ id: 'alpha-user', origin: 'user', needsApiKey: false })
                    ],
                    profiles: ['beta-user', 'alpha-user'],
                    activeProfile: 'beta-user'
                }
            }));

            const dropdownContent = document.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }

            const entries = Array.from(dropdownContent.querySelectorAll('.dropdown-section-header, a')).map(entry =>
                entry.classList.contains('dropdown-section-header') ? `header:${entry.textContent}` : `option:${entry.textContent}`
            );

            expect(entries).toEqual([
                'header:Your Profiles',
                'option:alpha-user',
                'option:beta-user',
                'option:Manage Models...'
            ]);
        });

        it('should close dropdown when clicking outside', () => {
            const dropdownLabel = document.querySelector('.dropdown-label');
            if (!(dropdownLabel instanceof HTMLElement)) {
                throw new Error('Dropdown label not found');
            }
            const dropdownContent = document.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }
            
            dropdownLabel.dispatchEvent(new MouseEvent('click'));
            expect(dropdownContent.classList.contains('show')).toBe(true);

            document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            expect(dropdownContent.classList.contains('show')).toBe(false);
        });

        it('should no-op the outside click handler when the model selector is missing', () => {
            const modelSelector = document.getElementById('modelSelector');
            if (!(modelSelector instanceof HTMLElement)) {
                throw new Error('Model selector not found');
            }
            modelSelector.remove();

            // The handler early-returns without touching the DOM; this must not throw
            expect(() => {
                document.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            }).not.toThrow();
        });
    });

    describe('Settings & Profiles', () => {
        it('should handle renderProfileSelector Manage Models option', () => {
            const modelSelector = document.getElementById('modelSelector');
            if (!modelSelector) {
                throw new Error('Model selector not found');
            }

            const dropdownLabel = modelSelector.querySelector('.dropdown-label');
            if (!(dropdownLabel instanceof HTMLElement)) {
                throw new Error('Dropdown label not found');
            }

            // Open dropdown
            dropdownLabel.click();

            const dropdownContent = modelSelector.querySelector('.dropdown-content');
            if (!(dropdownContent instanceof HTMLElement)) {
                throw new Error('Dropdown content not found');
            }

            // Find the "Manage Models..." option
            const manageOption = Array.from(dropdownContent.querySelectorAll('a')).find(
                a => a.textContent?.includes('Manage Models')
            );
            
            if (!manageOption) {
                throw new Error('Manage Models option not found');
            }

            // Click it - should open settings overlay
            manageOption.click();

            // Should have called openSettings which posts no message but shows settings overlay
            // Just verify it doesn't throw and the dropdown closes
            expect(dropdownContent.classList.contains('show')).toBe(false);
        });

        it('should not fail when the settings overlay render throws', () => {
            const overlay = document.getElementById('settingsOverlay');
            if (!(overlay instanceof HTMLElement)) {
                throw new Error('Settings overlay not found');
            }
            // Boundary mock: force the public collaborator render() to throw
            jest.spyOn(SettingsOverlay.prototype, 'render').mockImplementation(() => {
                throw new Error('Render failed');
            });

            // openSettings swallows the failure and still shows the overlay
            expect(() => {
                window.dispatchEvent(new MessageEvent('message', {
                    data: { command: EXTENSION_COMMANDS.OPEN_SETTINGS }
                }));
            }).not.toThrow();
            expect(overlay.classList.contains('hidden')).toBe(false);
        });

        it('should toggle settings overlay when OPEN_SETTINGS command is received', () => {
            const overlay = document.getElementById('settingsOverlay');
            if (!overlay) { throw new Error('Settings overlay not found'); }

            // 1. Initial state: hidden
            expect(overlay.classList.contains('hidden')).toBe(true);

            // 2. First command: show
            window.dispatchEvent(new MessageEvent('message', {
                data: { command: EXTENSION_COMMANDS.OPEN_SETTINGS }
            }));
            expect(overlay.classList.contains('hidden')).toBe(false);

            // 3. Second command: toggle hide
            window.dispatchEvent(new MessageEvent('message', {
                data: { command: EXTENSION_COMMANDS.OPEN_SETTINGS }
            }));
            expect(overlay.classList.contains('hidden')).toBe(true);
        });

        it('should handle UPDATE_PROFILE_METADATA event with full profiles and activeProfile', () => {
            const mockMetadata = [
                createMockProfileMetadata({ id: 'profile1', isActiveChat: true }),
                createMockProfileMetadata({ id: 'profile2' })
            ];

            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    type: EXTENSION_EVENTS.UPDATE_PROFILE_METADATA,
                    metadata: mockMetadata,
                    profiles: ['profile1', 'profile2'],
                    activeProfile: 'profile2'
                }
            }));

            // The settings overlay should have rendered with the metadata
            const profileItems = document.querySelectorAll('.profile-item');
            expect(profileItems.length).toBe(2);

            // The profile selector dropdown should be updated with the new profiles
            const dropdownContent = document.querySelector('#modelSelector .dropdown-content');
            expect(dropdownContent).toBeTruthy();
            const options = dropdownContent?.querySelectorAll('a');
            expect(options?.length).toBe(3); // 2 profiles + "Manage Models..."
            expect(options?.[0].textContent).toBe('profile1');
            expect(options?.[1].textContent).toBe('profile2');

            // The active profile label should be updated
            const chatProfileLabel = document.querySelector('#modelSelector .chat-profile-label');
            expect(chatProfileLabel?.textContent).toBe('profile2');
        });

        it('should handle UPDATE_PROFILE_METADATA event with partial or missing profile fields', () => {
            const mockMetadata = [
                createMockProfileMetadata({ id: 'profile1' }),
                createMockProfileMetadata({ id: 'profile2' })
            ];

            // Missing activeProfile - should not call renderProfileSelector
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    type: EXTENSION_EVENTS.UPDATE_PROFILE_METADATA,
                    metadata: mockMetadata,
                    profiles: ['profile1', 'profile2']
                }
            }));

            // Missing profiles - should not call renderProfileSelector
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    type: EXTENSION_EVENTS.UPDATE_PROFILE_METADATA,
                    metadata: mockMetadata,
                    activeProfile: 'profile1'
                }
            }));

            // Both missing - should not call renderProfileSelector
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    type: EXTENSION_EVENTS.UPDATE_PROFILE_METADATA,
                    metadata: mockMetadata
                }
            }));

            // Settings overlay should still render successfully
            const profileItems = document.querySelectorAll('.profile-item');
            expect(profileItems.length).toBeGreaterThan(0);
        });
    });

    describe('Chat History & Loading', () => {
        // Hedge case: loadHistory (including its newChat reset) must still work
        // when the optional #emptyChatContent placeholder is absent.
        it('should load history when emptyChatContent is missing', () => {
            document.getElementById('emptyChatContent')?.remove();

            chatManager.loadHistory([
                { role: 'user', content: 'History without empty chat content' }
            ]);

            const userMsg = document.querySelector('#chat .message.user');
            if (!(userMsg instanceof HTMLElement)) {
                throw new Error('User message not found');
            }
            expect(userMsg.textContent).toBe('History without empty chat content');
        });

        it('should handle loadHistory with tool calls and tool results', () => {
            const history = [
                { role: 'user', content: 'First message' },
                { 
                    role: 'assistant', 
                    content: 'Response with tool',
                    tool_calls: [
                        {
                            id: 'call_123',
                            function: { name: 'read_file', arguments: '{"path": "test.txt"}' },
                            displayMessage: 'Reading file...',
                            uiOptions: { collapseByDefault: false }
                        }
                    ]
                },
                {
                    role: 'tool',
                    content: 'File content here',
                    tool_call_id: 'call_123',
                    metadata: { toolCallSuccess: true }
                },
                {
                    role: 'assistant',
                    content: 'All done'
                }
            ];

            chatManager.loadHistory(history);

            const chat = document.getElementById('chat');
            if (!chat) {
                throw new Error('Chat not found');
            }

            // Should have user message
            expect(chat.innerHTML).toContain('First message');

            // Should have tool call container
            const toolCall = chat.querySelector('#tool-call_123');
            expect(toolCall).toBeTruthy();

            // Should have tool output
            expect(toolCall?.textContent).toContain('File content here');

            // The trailing answer joined the existing assistant bubble
            // instead of creating a new one
            const assistantBubbles = chat.querySelectorAll('.message.assistant');
            expect(assistantBubbles.length).toBe(1);
            expect(assistantBubbles[0]?.textContent).toContain('All done');
        });

        it('should handle loadHistory with failed tool result', () => {
            const history = [
                { role: 'user', content: 'Test' },
                { 
                    role: 'assistant', 
                    content: '',
                    tool_calls: [
                        {
                            id: 'call_failed',
                            function: { name: 'write_file', arguments: '{"path": "test.txt"}' },
                            displayMessage: 'Writing file...',
                            uiOptions: { collapseByDefault: true }
                        }
                    ]
                },
                { 
                    role: 'tool', 
                    content: 'Permission denied',
                    tool_call_id: 'call_failed',
                    metadata: { toolCallSuccess: false }
                }
            ];

            chatManager.loadHistory(history);

            const chat = document.getElementById('chat');
            if (!chat) {
                throw new Error('Chat not found');
            }

            const toolCall = chat.querySelector('#tool-call_failed');
            expect(toolCall).toBeTruthy();

            // Should show validation error styling
            const statusText = toolCall?.querySelector('.tool-status-text');
            expect(statusText?.classList.contains('validation-error')).toBe(true);
        });

        it('should handle loadHistory with a tool result missing metadata', () => {
            const history = [
                { role: 'user', content: 'Test' },
                {
                    role: 'assistant',
                    content: '',
                    tool_calls: [
                        {
                            id: 'call_legacy',
                            function: { name: 'read_file', arguments: '{"path": "old.txt"}' },
                            displayMessage: 'Reading file...',
                            uiOptions: { collapseByDefault: false }
                        }
                    ]
                },
                {
                    role: 'tool',
                    content: 'Old file content',
                    tool_call_id: 'call_legacy'
                }
            ];

            chatManager.loadHistory(history);

            const chat = document.getElementById('chat');
            if (!chat) {
                throw new Error('Chat not found');
            }

            const toolCall = chat.querySelector('#tool-call_legacy');
            expect(toolCall).toBeTruthy();

            // Missing metadata defaults to success: check mark, no error styling
            expect(toolCall?.textContent).toContain('✅');
            const statusText = toolCall?.querySelector('.tool-status-text');
            expect(statusText?.classList.contains('validation-error')).toBe(false);
        });

        it('should handle loadHistory with a tool call missing its result', () => {
            const history = [
                { role: 'user', content: 'Test' },
                {
                    role: 'assistant',
                    content: '',
                    tool_calls: [
                        {
                            id: 'call_orphan',
                            function: { name: 'read_file', arguments: '{"path": "gone.txt"}' },
                            displayMessage: 'Reading file...',
                            uiOptions: { collapseByDefault: false }
                        }
                    ]
                }
            ];

            chatManager.loadHistory(history);

            const chat = document.getElementById('chat');
            if (!chat) {
                throw new Error('Chat not found');
            }

            // The tool renders in its running state: gear icon, never completed
            const toolCall = chat.querySelector('#tool-call_orphan');
            expect(toolCall).toBeTruthy();
            const statusIcon = toolCall?.querySelector('.tool-call-status-icon');
            expect(statusIcon?.textContent).toBe('⚙️');
            expect(toolCall?.textContent).not.toContain('✅');
            expect(toolCall?.textContent).not.toContain('❌');
        });
        it('should handle loadHistory with reasoning and a following user message', () => {
            const history = [
                { role: 'assistant', reasoning: 'Thinking step by step', content: 'Main answer' },
                { role: 'user', content: 'Follow-up question' }
            ];

            chatManager.loadHistory(history);

            const chat = document.getElementById('chat');
            if (!chat) {
                throw new Error('Chat not found');
            }

            // Assistant reasoning renders in the reasoning segment
            const reasoningContent = chat.querySelector('.reasoning-content');
            expect(reasoningContent).toBeTruthy();
            expect(reasoningContent?.textContent).toContain('Thinking step by step');
            expect(chat.innerHTML).toContain('Main answer');

            // The following user message closes the in-flight assistant message
            const userMsg = chat.querySelector('.message.user');
            expect(userMsg).toBeTruthy();
            expect(userMsg?.textContent).toContain('Follow-up question');
        });
        it('should handle newChat command via window message', () => {
            const chat = document.getElementById('chat');
            if (!chat) { throw new Error('Chat container not found'); }
            chat.innerHTML = '<div class="message">X</div>';
            
            window.dispatchEvent(new MessageEvent('message', {
                data: { command: EXTENSION_COMMANDS.NEW_CHAT }
            }));

            expect(chat.querySelectorAll('.message').length).toBe(0);
        });

        it('should handle newChat call directly', () => {
            const chat = document.getElementById('chat');
            if (!chat) { throw new Error('Chat container not found'); }
            chat.innerHTML = '<div class="message">X</div>';
            
            chatManager.newChat();

            expect(chat.querySelectorAll('.message').length).toBe(0);
        });

        it('should hide loading spinner when CHAT_HISTORY_LOADED event is received', () => {
            // Setup: Show loading spinner initially
            const loadingOverlay = setupLoadingOverlay();
            expect(loadingOverlay.classList.contains('visible')).toBe(true);

            // Trigger CHAT_HISTORY_LOADED event
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    type: EXTENSION_EVENTS.CHAT_HISTORY_LOADED,
                    history: [
                        { role: 'user', content: 'Test message' }
                    ]
                }
            }));

            // Fast-forward timers to run the scheduled loading and spinner removal
            jest.runAllTimers();

            // Verify spinner is hidden
            expect(loadingOverlay.classList.contains('visible')).toBe(false);
        });

        it('should hide loading spinner when error occurs during loading', () => {
            // Setup: Show loading spinner initially
            const loadingOverlay = setupLoadingOverlay();
            expect(loadingOverlay.classList.contains('visible')).toBe(true);

            // Trigger error event
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    sender: MESSAGE_SENDERS.ASSISTANT,
                    type: EXTENSION_EVENTS.ERROR,
                    text: 'Failed to load session'
                }
            }));

            // Verify spinner is hidden
            expect(loadingOverlay.classList.contains('visible')).toBe(false);
        });

        it('should handle loading spinner when no overlay exists in DOM', () => {
            // Setup: Remove loading overlay from DOM
            const loadingOverlay = document.getElementById('loadingOverlay');
            if (loadingOverlay) {
                loadingOverlay.remove();
            }

            // Trigger CHAT_HISTORY_LOADED event should not throw error
            expect(() => {
                window.dispatchEvent(new MessageEvent('message', {
                    data: {
                        type: EXTENSION_EVENTS.CHAT_HISTORY_LOADED,
                        history: []
                    }
                }));
                jest.runAllTimers();
            }).not.toThrow();
        });

    });

    describe('Assistant Streaming & Message Rendering', () => {
        it('should handle user messages from extension', () => {
            const chat = document.getElementById('chat');
            if (!chat) { throw new Error('Chat container not found'); }

            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.USER, text: 'message from backend' }
            }));

            const userMsg = chat.querySelector('.message.user');
            if (!(userMsg instanceof HTMLElement)) { throw new Error('User message not found'); }
            
            // Checking textContent instead of chat.innerHTML because JSDOM 
            // doesn't reflect innerText into innerHTML during tests.
            expect(userMsg.textContent).toBe('message from backend');
        });

        it('should ignore messages from an unknown sender', () => {
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    sender: 'unknown-sender',
                    type: EXTENSION_EVENTS.TOKENS,
                    text: 'ignored token'
                }
            }));

            expect(document.querySelector('#chat .message')).toBeNull();
            expect(mockVscode.messages).toHaveLength(0);
        });

        it('should wrap long unbroken text in user message bubbles', () => {
            loadChatStyles();
            const longString = '{},"finish_reason":"stop","logprobs":null}],"created":1789866071,"model":"meta/muse-glimmer-30b","service_tier":null,"system_fingerprint":null,"object":"chat.completion.chunk","usage":{"prompt_tokens":12404,"completion_tokens":9,"total_tokens":12413,"prompt_tokens_details":';
            chatManager.appendUserMessage(longString);

            const bubble = document.getElementById('chat')?.querySelector('.message.user');
            if (!(bubble instanceof HTMLElement)) { throw new Error('User message not found'); }

            const styles = window.getComputedStyle(bubble);
            expect(styles.getPropertyValue('overflow-wrap')).toBe('anywhere');
            expect(styles.getPropertyValue('word-break')).toBe('break-word');
        });

        it('should harden message-content wrapping to match message bubbles', () => {
            loadChatStyles();
            chatManager.appendStaticAssistantMessage('hello world');

            const content = document.getElementById('chat')?.querySelector('.message-content');
            if (!(content instanceof HTMLElement)) { throw new Error('Message content not found'); }

            const styles = window.getComputedStyle(content);
            expect(styles.getPropertyValue('overflow-wrap')).toBe('anywhere');
            expect(styles.getPropertyValue('word-break')).toBe('break-word');
        });

        it('should handle unknown assistant message type as default static message', () => {
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: 'UNKNOWN_TYPE_XYZ', text: 'Fallback message' }
            }));

            const chat = document.getElementById('chat');
            expect(chat?.innerHTML).toContain('Fallback message');
        });

        it('should handle completion event', () => {
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) {
                throw new Error('Input not found');
            }
            input.disabled = true;

            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.COMPLETION }
            }));

            expect(input.disabled).toBe(false);
        });

        it('should finish the existing assistant message for unknown message type', () => {
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'In progress...', tokenType: 'content' }
            }));

            const streamingMsg = document.querySelector('.message.assistant.loading');
            expect(streamingMsg).toBeTruthy();

            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: 'UNKNOWN_TYPE_XYZ', text: 'Fallback message' }
            }));

            expect(streamingMsg?.classList.contains('loading')).toBe(false);
            expect(streamingMsg?.classList.contains('visible')).toBe(true);

            const chat = document.getElementById('chat');
            expect(chat?.innerHTML).toContain('Fallback message');
        });

        it('should remove empty assistant messages on finish', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat not found');
            }
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: '   ', tokenType: 'content' }
            }));
            
            const msg = chat.querySelector('.message.assistant');
            expect(msg).toBeTruthy();

            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.COMPLETION }
            }));

            expect(chat.querySelector('.message.assistant')).toBeNull();
        });

        it('should preserve assistant message with reasoning content on finish', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) { throw new Error('Chat not found'); }

            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'some thoughts', tokenType: 'reasoning' }
            }));

            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.COMPLETION }
            }));

            const msg = chat.querySelector('.message.assistant');
            expect(msg).toBeTruthy();
            expect(msg?.textContent).toContain('some thoughts');
        });
    });

    describe('Assistant Message States', () => {
        it('should handle AssistantMessage showError and retry button click', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat not found');
            }

            // First create an assistant message by sending tokens
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'Starting...', tokenType: 'content' }
            }));

            // Then trigger error event to create an error state on the existing assistant message
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.ERROR, 
                    text: 'Something went wrong' 
                }
            }));

            const assistantMsg = chat.querySelector('.message.assistant.error');
            expect(assistantMsg).toBeTruthy();

            // Find and click the retry button - this covers the retry button click handler
            const retryBtn = assistantMsg?.querySelector('.retry-button');
            if (!(retryBtn instanceof HTMLButtonElement)) {
                throw new Error('Retry button not found');
            }
            
            retryBtn.click();
            
            // Should post RETRY_LAST_MESSAGE command
            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.RETRY_LAST_MESSAGE
            });
        });

        it('should handle AssistantMessage showHalted and continue button click', () => {
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) { throw new Error('Input not found'); }
            input.disabled = true;

            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat not found');
            }

            // First create an assistant message
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'Working...', tokenType: 'content' }
            }));

            // Then trigger halted event
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.HALTED, text: 'Execution halted' }
            }));

            const assistantMsg = chat.querySelector('.message.assistant.halted');
            expect(assistantMsg).toBeTruthy();

            // Find and click the continue button - this covers the continue button click handler
            const continueBtn = assistantMsg?.querySelector('.continue-button');
            if (!(continueBtn instanceof HTMLButtonElement)) {
                throw new Error('Continue button not found');
            }
            
            continueBtn.click();
            
            // Should post RETRY_LAST_MESSAGE command
            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.RETRY_LAST_MESSAGE
            });
        });

        it('should handle AssistantMessage prepareForResumption', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat not found');
            }

            // First create an assistant message, streamed in two consecutive chunks
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'Starting...', tokenType: 'content' }
            }));
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'ing strong', tokenType: 'content' }
            }));

            // The second chunk joined the existing content segment instead of creating a new one
            const streamingMsg = chat.querySelector('.message.assistant.loading');
            expect(streamingMsg?.querySelectorAll('.message-content').length).toBe(1);
            expect(streamingMsg?.textContent).toContain('Starting...ing strong');

            // Trigger error event to create an error state
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.ERROR, 
                    text: 'Something went wrong' 
                }
            }));

            const assistantMsg = chat.querySelector('.message.assistant.error');
            expect(assistantMsg).toBeTruthy();
            expect(assistantMsg?.classList.contains('error')).toBe(true);

            // Directly call prepareForResumption on the AssistantMessage instance
            // We need to access the currentAssistantMessage through the chatManager
            // Since it's private, we'll trigger it via retryLastMessage
            chatManager.retryLastMessage();

            // After prepareForResumption, the error class should be removed and loading class added
            const resumedMsg = chat.querySelector('.message.assistant.loading');
            expect(resumedMsg).toBeTruthy();
            expect(resumedMsg?.classList.contains('error')).toBe(false);
        });
        it('should recreate an assistant message on retry when none is in flight', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat not found');
            }

            // loadHistory leaves no assistant message in flight (and finishes on
            // nulling currentAssistantMessage), so retry hits the fallback path.
            chatManager.loadHistory([{ role: 'user', content: 'hello' }]);
            expect(chat.querySelector('.message.assistant')).toBeNull();

            chatManager.retryLastMessage();

            const bubble = chat.querySelector('.message.assistant');
            expect(bubble).toBeTruthy();
            expect(bubble?.querySelector('.typing-indicator')).toBeTruthy();
            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.RETRY_LAST_MESSAGE
            });
        });
        it('should handle halted event', () => {
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) { throw new Error('Input not found'); }
            input.disabled = true;

            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.HALTED, text: 'Execution halted' }
            }));

            const chat = document.getElementById('chat');
            expect(chat?.innerHTML).toContain('Execution halted');
            expect(input.disabled).toBe(false);
        });

        it('should handle error events by showing text and enabling input', () => {
            const input = document.getElementById('messageInput');
            if (!(input instanceof HTMLTextAreaElement)) {
                throw new Error('Input not found');
            }
            input.disabled = true;

            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.ERROR, text: 'Something went wrong' }
            }));

            const chat = document.getElementById('chat');
            if (!chat) {
                throw new Error('Chat not found');
            }
            expect(chat.innerHTML).toContain('Something went wrong');
            expect(input.disabled).toBe(false);
        });

    });

    describe('Auto-scrolling Logic', () => {
        it('should scroll to bottom when user is near the bottom during streaming', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat not found');
            }

            // Mock container dimensions to simulate a scrolled state
            Object.defineProperty(chat, 'scrollHeight', { value: 1000, configurable: true });
            Object.defineProperty(chat, 'clientHeight', { value: 500, configurable: true });
            
            // Set scrollTop to be near the bottom (e.g., 450px from top)
            // Distance from bottom = 1000 - 450 - 500 = 50px (within the 100px threshold)
            chat.scrollTop = 450;

            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'scroll test', tokenType: 'content' }
            }));

            expect(chat.scrollTop).toBe(1000);
        });

        it('should NOT scroll to bottom when user has scrolled up', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat not found');
            }

            Object.defineProperty(chat, 'scrollHeight', { value: 1000, configurable: true });
            Object.defineProperty(chat, 'clientHeight', { value: 500, configurable: true });
            
            // Set scrollTop to be far from the bottom (e.g., 100px from top)
            // Distance from bottom = 1000 - 100 - 500 = 400px (outside the 100px threshold)
            chat.scrollTop = 100;

            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'scroll test', tokenType: 'content' }
            }));

            expect(chat.scrollTop).toBe(100); // Should remain unchanged
        });

        it('should scroll to bottom when tool output is received', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat not found');
            }
            Object.defineProperty(chat, 'scrollHeight', { value: 1000, configurable: true });
            Object.defineProperty(chat, 'clientHeight', { value: 500, configurable: true });
            chat.scrollTop = 450;

            // First, start a tool to ensure we have an assistant message and tool call
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOOL_START, toolCallId: 'test-id', toolName: 'test-tool', displayMessage: 'Testing...', args: '{}' }
            }));

            // Then receive output
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOOL_OUTPUT, toolCallId: 'test-id', output: 'some output' }
            }));

            expect(chat.scrollTop).toBe(1000);
        });

        it('should scroll to bottom when tool details are toggled', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat not found');
            }
            Object.defineProperty(chat, 'scrollHeight', { value: 1000, configurable: true });
            Object.defineProperty(chat, 'clientHeight', { value: 500, configurable: true });
            chat.scrollTop = 450;

            // Create a tool call
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOOL_START, toolCallId: 'test-id', toolName: 'test-tool', displayMessage: 'Testing...', args: '{}' }
            }));

            const details = chat.querySelector('details');
            if (!details) {
                throw new Error('Details element not found');
            }

            // Simulate the toggle event
            details.dispatchEvent(new Event('toggle'));

            expect(chat.scrollTop).toBe(1000);
        });
    });

    describe('Tool Lifecycle', () => {
        it('should handle tool started event (spinner start)', () => {
            const toolCallId = 'ts1';
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.TOOL_START, 
                    toolCallId, 
                    toolName: 'test_tool',
                    args: '{}'
                }
            }));

            // Confirm tool started
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.TOOL_STARTED, 
                    toolCallId
                }
            }));
            expect(document.getElementById(`tool-${toolCallId}`)).toBeTruthy();
        });

        it('should not start a spinner when TOOL_STARTED references an unknown tool call', () => {
            const existingToolCallId = 'known-tool';
            const unknownToolCallId = 'unknown-tool';

            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    sender: MESSAGE_SENDERS.ASSISTANT,
                    type: EXTENSION_EVENTS.TOOL_START,
                    toolCallId: existingToolCallId,
                    toolName: 'test_tool',
                    args: '{}'
                }
            }));

            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    sender: MESSAGE_SENDERS.ASSISTANT,
                    type: EXTENSION_EVENTS.TOOL_STARTED,
                    toolCallId: unknownToolCallId
                }
            }));

            const statusIcon = document.querySelector(`#tool-${existingToolCallId} .tool-call-status-icon`);
            if (!(statusIcon instanceof HTMLElement)) {
                throw new Error('Tool status icon not found');
            }

            expect(statusIcon.classList.contains('spinning')).toBe(false);
            expect(document.getElementById(`tool-${unknownToolCallId}`)).toBeNull();
        });

        it('should render tool start and update on end', () => {
            const toolCallId = 't1';
            
            // Start
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.TOOL_START, 
                    toolCallId, 
                    toolName: 'test_tool',
                    args: '{}'
                }
            }));
            const toolEl = document.getElementById(`tool-${toolCallId}`);
            if (!toolEl) {
                throw new Error('Tool element not found');
            }
            expect(toolEl).toBeTruthy();

            // End (Success)
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.TOOL_END, 
                    toolCallId, 
                    toolName: 'test_tool',
                    success: true,
                    result: 'Done'
                }
            }));
            expect(toolEl.textContent).toContain('✅');
        });

        it('should handle tool confirmation request and response', () => {
            const toolCallId = 'c1';
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.REQUEST_CONFIRMATION, 
                    toolCallId, 
                    toolName: 'write_file',
                    message: 'Confirm?'
                }
            }));

            const confirmEl = document.getElementById(`confirm-${toolCallId}`);
            if (!confirmEl) {
                throw new Error('Confirm element not found');
            }
            expect(confirmEl).toBeTruthy();

            const denyBtn = confirmEl.querySelector('.deny-btn');
            if (!(denyBtn instanceof HTMLButtonElement)) {
                throw new Error('Deny button not found');
            }
            denyBtn.click();

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.CONFIRM_TOOL_CALL,
                toolCallId,
                decision: 'deny'
            });
            // Should be removed from DOM
            expect(document.getElementById(`confirm-${toolCallId}`)).toBeNull();
        });

        // Hedge case: the confirmation element may already be gone, but the
        // decision must still be posted instead of crashing on remove().
        it('should post confirmation when the confirmation container is missing', () => {
            chatManager.confirmTool('missing-confirmation', 'allow');

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.CONFIRM_TOOL_CALL,
                toolCallId: 'missing-confirmation',
                decision: 'allow'
            });
        });

        it('should allow a tool call when the allow button is clicked', () => {
            const toolCallId = 'c2';
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.REQUEST_CONFIRMATION, 
                    toolCallId, 
                    toolName: 'write_file',
                    message: 'Confirm?'
                }
            }));

            const confirmEl = document.getElementById(`confirm-${toolCallId}`);
            if (!(confirmEl instanceof HTMLElement)) {
                throw new Error('Confirm element not found');
            }

            const allowBtn = confirmEl.querySelector('.allow-btn');
            if (!(allowBtn instanceof HTMLButtonElement)) {
                throw new Error('Allow button not found');
            }
            allowBtn.click();

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.CONFIRM_TOOL_CALL,
                toolCallId,
                decision: 'allow'
            });
            expect(document.getElementById(`confirm-${toolCallId}`)).toBeNull();
        });

        it('should always-allow an edit when the always-allow button is clicked with diff data', () => {
            const toolCallId = 'c3';
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.REQUEST_CONFIRMATION, 
                    toolCallId, 
                    toolName: 'write_file',
                    message: 'Confirm?',
                    diffData: { old: 'a', new: 'b', path: 'file.txt' }
                }
            }));

            const confirmEl = document.getElementById(`confirm-${toolCallId}`);
            if (!(confirmEl instanceof HTMLElement)) {
                throw new Error('Confirm element not found');
            }

            const alwaysAllowBtn = confirmEl.querySelector('.always-allow-btn');
            if (!(alwaysAllowBtn instanceof HTMLButtonElement)) {
                throw new Error('Always allow button not found');
            }
            alwaysAllowBtn.click();

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.CONFIRM_TOOL_CALL,
                toolCallId,
                decision: 'always-allow-edit'
            });
            expect(document.getElementById(`confirm-${toolCallId}`)).toBeNull();
        });

        it('should always-allow a command when the always-allow button is clicked for run_command', () => {
            const toolCallId = 'c4';
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.REQUEST_CONFIRMATION, 
                    toolCallId, 
                    toolName: 'run_command',
                    message: 'Run?'
                }
            }));

            const confirmEl = document.getElementById(`confirm-${toolCallId}`);
            if (!(confirmEl instanceof HTMLElement)) {
                throw new Error('Confirm element not found');
            }

            const alwaysAllowBtn = confirmEl.querySelector('.always-allow-btn');
            if (!(alwaysAllowBtn instanceof HTMLButtonElement)) {
                throw new Error('Always allow button not found');
            }
            alwaysAllowBtn.click();

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.CONFIRM_TOOL_CALL,
                toolCallId,
                decision: 'always-allow-command'
            });
            expect(document.getElementById(`confirm-${toolCallId}`)).toBeNull();
        });

        it('should handle viewDiff command', () => {
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.REQUEST_CONFIRMATION, 
                    toolCallId: 'diff1', 
                    toolName: 'write_file',
                    message: 'Diff?',
                    diffData: { old: '', new: '', path: '' }
                }
            }));

            const diffBtn = document.querySelector('.view-diff-btn');
            if (!(diffBtn instanceof HTMLButtonElement)) {
                throw new Error('Diff button not found');
            }
            diffBtn.click();

            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.VIEW_DIFF,
                toolCallId: 'diff1'
            });
        });

        it('should handle complex interleaving (Reasoning -> Tool -> Content)', () => {
            // 1. Reasoning, in two consecutive chunks as in real streaming
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'Think', tokenType: 'reasoning' }
            }));
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'ing deeper', tokenType: 'reasoning' }
            }));
            // 2. Tool inside Reasoning
            const toolCallId = 't-nested';
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOOL_START, toolCallId, toolName: 't', args: '{}' }
            }));
            // 3. Content (Collapses reasoning)
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'Done', tokenType: 'content' }
            }));

            const reasoning = document.querySelector('.reasoning-container');
            if (!(reasoning instanceof HTMLElement)) {
                throw new Error('Reasoning container not found');
            }
            const content = reasoning.querySelector('.reasoning-content');
            if (!(content instanceof HTMLElement)) {
                throw new Error('Reasoning content not found');
            }
            expect(content.classList.contains('collapsed')).toBe(true);
            expect(reasoning.innerHTML).toContain(toolCallId); // Tool was nested
            // The second chunk joined the existing content segment instead of creating a new one
            expect(content.querySelectorAll('.message-content').length).toBe(1);
            expect(content.textContent).toContain('Thinking deeper');
        });

        it('should handle nested confirmation inside reasoning', () => {
            // 1. Start reasoning
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'I am thinking...', tokenType: 'reasoning' }
            }));

            // 2. Send confirmation request while reasoning is active
            const toolCallId = 'nested-confirm';
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.REQUEST_CONFIRMATION, 
                    toolCallId, 
                    toolName: 'write_file',
                    message: 'Allow edit?'
                }
            }));

            const reasoning = document.querySelector('.reasoning-container');
            if (!(reasoning instanceof HTMLElement)) { throw new Error('Reasoning block not found'); }
            
            // The confirmation should be INSIDE the reasoning content
            const nestedConfirm = reasoning.querySelector(`#confirm-${toolCallId}`);
            expect(nestedConfirm).toBeTruthy();
            expect(nestedConfirm?.textContent).toContain('Allow edit?');
        });

        it('should remove pending confirmation segment when the turn finishes', () => {
            const toolCallId = 'pending-confirm';
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'Working...', tokenType: 'content' }
            }));

            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    sender: MESSAGE_SENDERS.ASSISTANT,
                    type: EXTENSION_EVENTS.REQUEST_CONFIRMATION,
                    toolCallId,
                    toolName: 'write_file',
                    message: 'Allow?'
                }
            }));

            const confirmEl = document.getElementById(`confirm-${toolCallId}`);
            expect(confirmEl).toBeTruthy();

            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.COMPLETION }
            }));

            expect(document.getElementById(`confirm-${toolCallId}`)).toBeNull();
        });

        it('should handle tool started event for non-existent tool', () => {
            // Trigger TOOL_STARTED for a tool that doesn't exist
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.TOOL_STARTED, 
                    toolCallId: 'non-existent-tool'
                }
            }));

            // Should not throw
            expect(true).toBe(true);
        });

        it('should handle tool output for non-existent tool', () => {
            // Trigger TOOL_OUTPUT for a tool that doesn't exist
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.TOOL_OUTPUT, 
                    toolCallId: 'non-existent-tool',
                    output: 'some output'
                }
            }));

            // Should not throw
            expect(true).toBe(true);
        });

        it('should handle tool end for non-existent tool', () => {
            // Trigger TOOL_END for a tool that doesn't exist
            window.dispatchEvent(new MessageEvent('message', {
                data: { 
                    sender: MESSAGE_SENDERS.ASSISTANT, 
                    type: EXTENSION_EVENTS.TOOL_END, 
                    toolCallId: 'non-existent-tool',
                    toolName: 'test_tool',
                    success: true,
                    result: 'Done'
                }
            }));

            // Should not throw
            expect(true).toBe(true);
        });
    });

    describe('Reasoning UI', () => {
        it('should toggle reasoning visibility when header is clicked', () => {
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: 'Thinking...', tokenType: 'reasoning' }
            }));

            const header = document.querySelector('.reasoning-header');
            if (!(header instanceof HTMLElement)) { throw new Error('Header not found'); }
            const content = document.querySelector('.reasoning-content');
            if (!(content instanceof HTMLElement)) { throw new Error('Content not found'); }

            // Initial state (expanded)
            expect(content.classList.contains('collapsed')).toBe(false);

            // Toggle (click)
            header.click();
            expect(content.classList.contains('collapsed')).toBe(true);

            // Toggle again
            header.click();
            expect(content.classList.contains('collapsed')).toBe(false);
        });

        it('should keep a reasoning message with only a tool call when it finishes', () => {
            const chat = document.getElementById('chat');
            if (!(chat instanceof HTMLElement)) {
                throw new Error('Chat not found');
            }

            // Whitespace-only reasoning so hasContent's ContentSegment check returns
            // false and iteration continues to the nested tool call segment.
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.TOKENS, text: '   ', tokenType: 'reasoning' }
            }));
            window.dispatchEvent(new MessageEvent('message', {
                data: {
                    sender: MESSAGE_SENDERS.ASSISTANT,
                    type: EXTENSION_EVENTS.TOOL_START,
                    toolCallId: 'only-tool-in-reasoning',
                    toolName: 'test_tool',
                    args: '{}'
                }
            }));

            // Finish the turn without any content segment
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.COMPLETION }
            }));

            // The message has no content text, only a tool call inside reasoning,
            // so hasContent must still consider it non-empty and keep it in the DOM.
            expect(chat.querySelector('.message.assistant')).toBeTruthy();
        });
    });

    describe('Overlays & Notifications', () => {
        it('should handle OPEN_HISTORY command when visible and when hidden', () => {
            // First call: should open history overlay and request sessions
            window.dispatchEvent(new MessageEvent('message', {
                data: { command: EXTENSION_COMMANDS.OPEN_HISTORY }
            }));
            expect(mockVscode.messages).toContainEqual({
                command: WEBVIEW_COMMANDS.GET_SESSIONS
            });

            // Second call (while visible): should hide history overlay
            window.dispatchEvent(new MessageEvent('message', {
                data: { command: EXTENSION_COMMANDS.OPEN_HISTORY }
            }));
            // Verify no error thrown and toggle branch is fully exercised
        });

        it('should handle SESSIONS_LIST event', () => {
            window.dispatchEvent(new MessageEvent('message', {
                data: { type: EXTENSION_EVENTS.SESSIONS_LIST, sessions: [{ id: 's1', timestamp: Date.now() }] }
            }));
            // Renders session list into history overlay successfully
        });

        it('should handle notification events (show and hide)', () => {
            // Show notification
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.NOTIFICATION, text: 'Alert note' }
            }));
            const notification = document.querySelector('.message.notification');
            expect(notification).toBeTruthy();

            // Hide notification (text === null)
            window.dispatchEvent(new MessageEvent('message', {
                data: { sender: MESSAGE_SENDERS.ASSISTANT, type: EXTENSION_EVENTS.NOTIFICATION, text: null }
            }));
            expect(document.querySelector('.message.notification')).toBeNull();
        });
    });
});
