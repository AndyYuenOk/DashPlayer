import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Home, RotateCw } from 'lucide-react';
import { cn } from '@/fronted/lib/utils';
import { DEFAULT_SIDE_WEB_URL, parseWebUrl, registerSideWebview } from './sideWebBridge';
import type { ElectronWebviewElement } from './webview';

/** 持久化侧边网页上次访问 URL 的 localStorage 键名。 */
const SIDE_WEB_URL_STORAGE_KEY = 'custom-side-web-url';

/**
 * 读取初始网页地址，缺失或异常时回退到默认 ChatGPT 地址。
 */
function getInitialUrl(): string {
    try {
        const saved = localStorage.getItem(SIDE_WEB_URL_STORAGE_KEY);
        if (saved) return parseWebUrl(saved)?.href ?? DEFAULT_SIDE_WEB_URL;
    } catch {
        // 忽略存储读取异常，使用默认地址
    }
    return DEFAULT_SIDE_WEB_URL;
}

/**
 * 渲染右侧网页面板，接收可选的容器样式，保留登录状态并支持发送字幕。
 */
const SideWebPane: React.FC<{ className?: string }> = ({ className }) => {
    const addressRef = useRef<HTMLInputElement>(null);
    const webviewRef = useRef<ElectronWebviewElement | null>(null);
    const [initialUrl] = useState<string>(getInitialUrl);
    const [urlInput, setUrlInput] = useState<string>(initialUrl);

    useEffect(() => {
        const el = webviewRef.current;
        if (!el) {
            return undefined;
        }
        registerSideWebview(el);

        const syncUrl = () => {
            try {
                const current = parseWebUrl(el.getURL())?.href;
                if (current) {
                    addressRef.current?.setCustomValidity('');
                    setUrlInput(current);
                    localStorage.setItem(SIDE_WEB_URL_STORAGE_KEY, current);
                }
            } catch {
                // webview 未就绪时忽略
            }
        };

        const applyDefaultZoom = () => {
            try {
                el.setZoomFactor(0.9);
            } catch {
                // webview 未就绪时忽略
            }
        };

        el.addEventListener('dom-ready', applyDefaultZoom);
        el.addEventListener('did-navigate', syncUrl);
        el.addEventListener('did-navigate-in-page', syncUrl);
        return () => {
            el.removeEventListener('dom-ready', applyDefaultZoom);
            el.removeEventListener('did-navigate', syncUrl);
            el.removeEventListener('did-navigate-in-page', syncUrl);
            registerSideWebview(null);
        };
    }, []);

    const navigateTo = async (target: string) => {
        const el = webviewRef.current;
        const address = addressRef.current;
        if (!el || !address) return;
        const url = parseWebUrl(target);
        if (!url) {
            address.setCustomValidity('请输入有效的 HTTP 或 HTTPS 网址');
            address.reportValidity();
            return;
        }
        address.setCustomValidity('');
        setUrlInput(url.href);
        try {
            await el.loadURL(url.href);
        } catch (error) {
            if (webviewRef.current !== el || address.value !== url.href || String(error).includes('ERR_ABORTED')) return;
            address.setCustomValidity('网页加载失败，请检查网址或网络');
            address.reportValidity();
            address.setCustomValidity('');
        }
    };

    const navigation = [
        { title: '后退', Icon: ArrowLeft, onClick: () => webviewRef.current?.canGoBack() && webviewRef.current.goBack() },
        { title: '前进', Icon: ArrowRight, onClick: () => webviewRef.current?.canGoForward() && webviewRef.current.goForward() },
        { title: '刷新', Icon: RotateCw, onClick: () => webviewRef.current?.reload() },
        { title: '回到 ChatGPT', Icon: Home, onClick: () => void navigateTo(DEFAULT_SIDE_WEB_URL) },
    ];

    return (
        <div className={cn('side-web-pane flex flex-col w-full h-full bg-background', className)}>
            <div className="flex items-center gap-1 px-2 h-9 shrink-0 border-b border-border/60 bg-stone-200/70 dark:bg-neutral-900/90">
                {navigation.map(({ title, Icon, onClick }) => (
                    <button
                        key={title}
                        type="button"
                        title={title}
                        onClick={onClick}
                        className="relative z-[60] no-drag p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground transition-colors"
                    >
                        <Icon className="w-3.5 h-3.5" />
                    </button>
                ))}
                <form
                    className="relative z-[60] no-drag flex-1 min-w-0 ml-1"
                    onSubmit={(e) => {
                        e.preventDefault();
                        void navigateTo(urlInput);
                    }}
                >
                    <input
                        ref={addressRef}
                        aria-label="网址"
                        type="text"
                        value={urlInput}
                        onChange={(e) => {
                            e.currentTarget.setCustomValidity('');
                            setUrlInput(e.currentTarget.value);
                        }}
                        onKeyDown={(e) => e.stopPropagation()}
                        className="w-full h-6 px-2 text-xs rounded bg-background/80 border border-border/60 text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                        placeholder={DEFAULT_SIDE_WEB_URL}
                    />
                </form>
            </div>
            <div className="flex-1 min-h-0 w-full relative">
                <webview
                    ref={webviewRef}
                    src={initialUrl}
                    partition="persist:chatgpt"
                    allowpopups={true}
                    className="w-full h-full"
                />
            </div>
        </div>
    );
};

export default SideWebPane;
