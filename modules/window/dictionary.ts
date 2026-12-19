import type { BrowserWindow, Session } from 'electron';

// 窗口重建时可能沿用同一个会话，避免反复替换请求监听器。
const configured = new WeakSet<Session>();

/** 仅处理有道词典域名的请求，移除本地页面的来源信息。 */
export function configureDictionary(win: BrowserWindow) {
    const { session } = win.webContents;
    if (configured.has(session)) return;
    session.webRequest.onBeforeSendHeaders(
        { urls: ['https://dict.youdao.com/*'] },
        (details, callback) => {
            for (const key of Object.keys(details.requestHeaders)) {
                if (/^(origin|referer)$/i.test(key)) delete details.requestHeaders[key];
            }
            callback({ requestHeaders: details.requestHeaders });
        }
    );
    configured.add(session);
}
