import type { ElectronWebviewElement } from './webview';
import { smartSentence } from '../../config.json';

export const DEFAULT_SIDE_WEB_URL = 'https://chatgpt.com';

export interface SendToChatGptResult {
    ok: boolean;
    reason?: string;
}

let activeWebview: ElectronWebviewElement | null = null;
const busy = new WeakSet<ElectronWebviewElement>();

export function registerSideWebview(webview: ElectronWebviewElement | null): void {
    activeWebview = webview;
}

/** 地址栏允许 HTTP(S)，无协议的域名默认使用 HTTPS。 */
export function parseWebUrl(raw: string): URL | null {
    const value = raw.trim();
    if (!value) return null;
    try {
        const hostWithPort = /^[\w.-]+:\d+(?:[/?#]|$)/.test(value);
        const explicitScheme = /^[a-z][\w+.-]*:/i.test(value) && !hostWithPort;
        const url = new URL(explicitScheme ? value : 'https://' + value);
        return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
    } catch {
        return null;
    }
}

/** 忽略右引号和右括号，省略号、称谓缩写等保留为待续状态。 */
export function shouldSubmitSubtitle(text: string): boolean {
    if (!smartSentence) return true;
    const end = text.trimEnd().replace(/["'”’」』）)\]】]+$/u, '').trimEnd();
    return /[。！？!?]$|(?<![.…])\.$/u.test(end) && !/\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|e\.g|i\.e)\.$/i.test(end);
}

/** 仅在目标页内运行。每次异步等待后复核页面与草稿，点击后只观察，绝不重试提交。 */
function composerScript(url: string, text: string, submit: boolean): string {
    return String.raw`
    (async () => {
        const samePage = () => location.origin === ${JSON.stringify(DEFAULT_SIDE_WEB_URL)} && location.href === ${JSON.stringify(url)};
        const error = reason => ({ ok: false, reason });
        if (!samePage()) return error('page-changed');

        const visible = el => el.getClientRects().length && getComputedStyle(el).visibility === 'visible';
        function findInput() {
            for (const selector of [
                '#prompt-textarea', '#mobile-composer-prompt', '[data-testid="prompt-textarea"]',
                'form textarea[name="prompt-textarea"]', 'form [contenteditable="true"]',
                '[contenteditable="true"][role="textbox"]', 'form textarea'
            ]) {
                for (const el of document.querySelectorAll(selector)) {
                    if (visible(el) && (el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement)) return el;
                }
            }
        }
        const read = el => el.isContentEditable ? el.innerText.replace(/\n+$/, '') : el.value;
        const normalize = value => value.replace(/\s+/g, ' ').trim();
        const wait = () => new Promise(resolve => setTimeout(resolve, 50));

        function append(input, text) {
            input.focus();
            const current = read(input);
            const addition = current && !/\s$/.test(current) ? ' ' + text : text;
            const expected = current + addition;
            if (input.isContentEditable) {
                const selection = window.getSelection();
                const range = document.createRange();
                const last = input.lastElementChild;
                range.selectNodeContents(last?.matches('p') ? last : input);
                range.collapse(false);
                selection.removeAllRanges();
                selection.addRange(range);
                document.execCommand('insertText', false, addition);
            } else {
                const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')?.set;
                if (setter) setter.call(input, expected);
                else input.value = expected;
                input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: addition }));
            }
            return normalize(expected);
        }

        function findSendButton(form) {
            const candidates = [...(form || document).querySelectorAll('button')].filter(visible);
            const named = candidates.filter(button => button.dataset.testid === 'send-button' ||
                /^(Send( prompt| message)?|发送(提示|消息)?)$/i.test(button.getAttribute('aria-label') || ''));
            const buttons = named.length ? named : candidates.filter(button =>
                form && button.matches('button[type="submit"]:not([aria-label]):not([data-testid])'));
            return buttons.find(button => !button.matches(':disabled, [aria-disabled="true"]'));
        }

        async function confirmSubmission(input) {
            for (let attempt = 0; attempt < 50; attempt++) {
                await wait();
                if (!samePage()) return error('page-changed');
                const composer = input.isConnected && visible(input) ? input : findInput();
                if (composer && !normalize(read(composer))) return { ok: true };
            }
            return error('未确认发送，请检查对话和草稿');
        }

        const input = findInput();
        if (!input) return error('input-not-found');
        const expected = append(input, ${JSON.stringify(submit ? text : text + ' ')});
        const unchanged = () => input.isConnected && visible(input) && normalize(read(input)) === expected;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const form = input.closest('form');
        for (let attempt = 0; attempt <= 40; attempt++) {
            if (attempt) await wait();
            if (!samePage()) return error('page-changed');
            if (!unchanged()) return error(attempt ? '草稿已更改，已取消发送' : 'insert-failed');
            if (!${submit}) return { ok: true };
            const button = findSendButton(form);
            if (button) {
                button.click();
                return confirmSubmission(input);
            }
        }
        return error('send-unavailable');
    })().catch(error => ({ ok: false, reason: error.message || String(error) }));`;
}

/** 同一网页一次只处理一次点击，外部网页不会收到包含字幕的脚本。 */
export async function sendTextToChatGpt(rawText: string): Promise<SendToChatGptResult> {
    const text = rawText.trim();
    if (!text) return { ok: false, reason: 'empty' };
    const webview = activeWebview;
    if (!webview) return { ok: false, reason: 'webview-not-ready' };
    if (busy.has(webview)) return { ok: false, reason: 'busy' };
    busy.add(webview);
    try {
        const address = webview.getURL();
        if (!address) return { ok: false, reason: 'webview-not-ready' };
        const url = new URL(address);
        if (url.protocol !== 'https:' || url.origin !== DEFAULT_SIDE_WEB_URL) {
            return { ok: false, reason: '仅可向 ChatGPT 发送字幕' };
        }
        const script = composerScript(url.href, text, shouldSubmitSubtitle(text));
        const result = await webview.executeJavaScript<SendToChatGptResult>(script, true);
        if (activeWebview !== webview) return { ok: false, reason: 'page-changed' };
        return result ?? { ok: false, reason: 'unknown' };
    } catch (error) {
        return { ok: false, reason: error instanceof Error ? error.message : 'execute-failed' };
    } finally {
        busy.delete(webview);
    }
}
