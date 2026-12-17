import type { ElectronWebviewElement } from './webview';
import { smartSentence } from '../../config.json';

/** 默认嵌入的 ChatGPT 网页地址。 */
export const DEFAULT_SIDE_WEB_URL = 'https://chatgpt.com';

/** 发送字幕到 ChatGPT 网页的执行结果。 */
export interface SendToChatGptResult {
    /** 是否已按句末标点完成追加或提交。 */
    ok: boolean;
    /** 失败时的简短原因说明。 */
    reason?: string;
}

let activeWebview: ElectronWebviewElement | null = null;

/**
 * 注册当前活跃的侧边网页 `<webview>` 实例，供字幕发送按钮跨组件调用。
 *
 * @param webview 挂载后的 webview 元素；卸载时传 `null` 清理引用。
 */
export function registerSideWebview(webview: ElectronWebviewElement | null): void {
    activeWebview = webview;
}

/**
 * 根据字幕末尾的标点判断是否提交，忽略闭引号和右括号。
 * 省略号和常见称谓缩写的句点保留为待续状态。
 * @param text 当前字幕原文。
 * @returns 是否应连同已有草稿提交。
 */
export function shouldSubmitSubtitle(text: string): boolean {
    if (!smartSentence) return true;
    const end = text.trimEnd().replace(/["'”’」』）)\]】]+$/u, '').trimEnd();
    return /[。！？!?]$|(?<![.…])\.$/u.test(end) && !/\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|e\.g|i\.e)\.$/i.test(end);
}

/**
 * 在当前草稿末尾追加字幕。半句补一个空格并停留，完整句才点击发送。
 * @param rawText 当前字幕，首尾空白不参与拼接。
 * @returns 写入或提交结果，未能提交时保留已写入的草稿。
 */
export async function sendTextToChatGpt(rawText: string): Promise<SendToChatGptResult> {
    const text = rawText.trim();
    if (!text) {
        return { ok: false, reason: 'empty' };
    }
    if (!activeWebview) {
        return { ok: false, reason: 'webview-not-ready' };
    }

    const submit = shouldSubmitSubtitle(text);
    const script = `
        (async () => {
            const text = ${JSON.stringify(submit ? text : text + ' ')};
            const input =
                document.querySelector('#prompt-textarea') ||
                document.querySelector('form textarea[name="prompt-textarea"]') ||
                document.querySelector('form [contenteditable="true"]') ||
                document.querySelector('[contenteditable="true"][role="textbox"]');

            if (!input) {
                return { ok: false, reason: 'input-not-found' };
            }

            input.focus();

            const plain = input instanceof HTMLTextAreaElement || input instanceof HTMLInputElement;
            const current = plain ? input.value : input.textContent;
            const addition = current && !/\\s$/.test(current) ? ' ' + text : text;
            if (plain) {
                const proto = Object.getPrototypeOf(input);
                const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
                const nextValue = current + addition;
                if (descriptor && descriptor.set) {
                    descriptor.set.call(input, nextValue);
                } else {
                    input.value = nextValue;
                }
                input.dispatchEvent(new Event('input', { bubbles: true }));
            } else {
                // 在最后一段内插入，避免另起一行或覆盖已有选区。
                const selection = window.getSelection();
                const last = input.lastElementChild;
                const target = last?.matches('p:last-child') ? last : input;
                const range = document.createRange();
                range.selectNodeContents(target);
                range.collapse(false);
                selection.removeAllRanges();
                selection.addRange(range);
                if (!document.execCommand('insertText', false, addition) || input.textContent === current) {
                    return { ok: false, reason: 'insert-failed' };
                }
            }

            if (!${submit}) return { ok: true };

            // 等待网页更新草稿并启用发送按钮。
            await new Promise((resolve) => setTimeout(resolve, 100));

            const sendBtn =
                document.querySelector('button[data-testid="send-button"]') ||
                document.querySelector('button[aria-label="Send prompt"]') ||
                document.querySelector('button[aria-label*="Send"]') ||
                document.querySelector('button[aria-label*="发送"]') ||
                document.querySelector('form button[type="submit"]');

            if (sendBtn && !sendBtn.hasAttribute('disabled') && !sendBtn.disabled) {
                sendBtn.click();
                return { ok: true };
            }

            return { ok: false, reason: 'send-unavailable' };
        })();
    `;

    try {
        const result = await activeWebview.executeJavaScript<SendToChatGptResult>(script, true);
        return result ?? { ok: false, reason: 'unknown' };
    } catch (error) {
        return {
            ok: false,
            reason: error instanceof Error ? error.message : 'execute-failed',
        };
    }
}
