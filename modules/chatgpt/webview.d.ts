import type React from 'react';

/**
 * Electron `<webview>` DOM 元素扩展接口，补充常用导航与脚本注入方法。
 */
export interface ElectronWebviewElement extends HTMLElement {
    src: string;
    partition?: string;
    allowpopups?: boolean;
    canGoBack: () => boolean;
    canGoForward: () => boolean;
    goBack: () => void;
    goForward: () => void;
    reload: () => void;
    loadURL: (url: string) => Promise<void>;
    getURL: () => string;
    setZoomFactor: (factor: number) => void;
    executeJavaScript: <T = unknown>(code: string, userGesture?: boolean) => Promise<T>;
}

declare module 'react' {
    namespace JSX {
        interface IntrinsicElements {
            webview: React.DetailedHTMLProps<
                React.HTMLAttributes<ElectronWebviewElement> & {
                    src?: string;
                    partition?: string;
                    allowpopups?: boolean | string;
                    preload?: string;
                    useragent?: string;
                },
                ElectronWebviewElement
            >;
        }
    }
}
