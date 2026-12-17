import type { BrowserWindow } from 'electron';

/** 仅处理有道词典域名的请求，移除本地页面的来源信息。 */
export function configureDictionary(win: BrowserWindow) {
    win.webContents.session.webRequest.onBeforeSendHeaders(
        { urls: ['https://dict.youdao.com/*'] },
        (details, callback) => {
            for (const key of Object.keys(details.requestHeaders)) {
                if (/^(origin|referer)$/i.test(key)) delete details.requestHeaders[key];
            }
            callback({ requestHeaders: details.requestHeaders });
        }
    );
}
