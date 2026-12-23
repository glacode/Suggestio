/**
 * @jest-environment jsdom
 */
import { describe, it, expect, jest } from '@jest/globals';
import { MockWebviewApi, setupChatDom } from '../testUtils.js';
import type { InitialState } from '../../src/types.js';

describe('Webview bootstrap', () => {
    it('should initialize the chat manager only after DOMContentLoaded', async () => {
        setupChatDom();

        const initialState: InitialState = {
            chatProfileIds: ['profile1'],
            activeChatProfileId: 'profile1'
        };
        Object.defineProperty(window, 'initialState', {
            value: initialState,
            writable: true,
            configurable: true
        });

        const acquireVsCodeApi = jest.fn(() => new MockWebviewApi());
        Object.defineProperty(globalThis, 'acquireVsCodeApi', {
            value: acquireVsCodeApi,
            writable: true,
            configurable: true
        });

        await import('../../src/webView/main.js');

        expect(acquireVsCodeApi).toHaveBeenCalledTimes(1);
        expect(document.querySelector('.send-icon svg')).toBeNull();
        expect(document.getElementById('settingsOverlay')).toBeNull();
        expect(document.getElementById('historyOverlay')).toBeNull();

        document.dispatchEvent(new Event('DOMContentLoaded'));

        expect(document.querySelector('.send-icon svg')).not.toBeNull();
        expect(document.getElementById('settingsOverlay')).not.toBeNull();
        expect(document.getElementById('historyOverlay')).not.toBeNull();
        expect(document.querySelector('.chat-profile-label')?.textContent).toBe('profile1');
    });
});
