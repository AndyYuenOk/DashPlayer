import React, { useEffect, useRef, useState } from 'react';
import useLayout from '@/fronted/hooks/useLayout';
import { ArrowLeft, ArrowRight, Home, RotateCw } from 'lucide-react';
import { cn } from '@/fronted/lib/utils';
import { DEFAULT_SIDE_WEB_URL, registerSideWebview } from './sideWebBridge';
import type { ElectronWebviewElement } from './webview';

/** 持久化侧边网页上次访问 URL 的 localStorage 键名。 */
const SIDE_WEB_URL_STORAGE_KEY = 'custom-side-web-url';

/**
 * 读取初始网页地址，缺失或异常时回退到默认 ChatGPT 地址。
 */
function getInitialUrl(): string {
    try {
        const saved = localStorage.getItem(SIDE_WEB_URL_STORAGE_KEY);
        if (saved && /^https?:\/\//i.test(saved)) {
            return saved;
        }
    } catch {
        // 忽略存储读取异常，使用默认地址
    }
    return DEFAULT_SIDE_WEB_URL;
}

/**
 * 渲染右侧网页面板，接收可选的容器样式，保留登录状态并支持发送字幕。
 * 收起控制面板后三栏铺满播放页，此时按钮跟随字幕栏。展开面板时恢复原位。
 */
const SideWebPane: React.FC<{ className?: string }> = ({ className }) => {
    const showSideBar = useLayout((state) => state.showSideBar);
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
                const current = el.getURL?.();
                if (current) {
                    setUrlInput(current);
                    localStorage.setItem(SIDE_WEB_URL_STORAGE_KEY, current);
                }
            } catch {
                // webview 未就绪时忽略
            }
        };

        const applyDefaultZoom = () => {
            try {
                el.setZoomFactor?.(0.85);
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

    const navigateTo = (target: string) => {
        const trimmed = target.trim();
        if (!trimmed || !webviewRef.current) {
            return;
        }
        const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
        setUrlInput(normalized);
        void webviewRef.current.loadURL(normalized);
    };

    return (
        <div className={cn('side-web-pane flex flex-col w-full h-full bg-background', className)}>
            {/* 以网页左边缘为锚点，让整组按钮随分隔条移动，留在字幕栏右下角。 */}
            {!showSideBar && (
                <style>{`
                    .side-web-pane { anchor-name: --side-web; }
                    .fixed:has(.lucide-layout-grid) {
                        right: calc(anchor(--side-web left) + 2rem);
                        bottom: calc(anchor(--side-web bottom) + 2rem);
                    }
                `}</style>
            )}
            <div className="flex items-center gap-1 px-2 h-9 shrink-0 border-b border-border/60 bg-stone-200/70 dark:bg-neutral-900/90">
                <button
                    type="button"
                    title="后退"
                    onClick={() => webviewRef.current?.canGoBack() && webviewRef.current.goBack()}
                    className="relative z-[60] no-drag p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground transition-colors"
                >
                    <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                    type="button"
                    title="前进"
                    onClick={() => webviewRef.current?.canGoForward() && webviewRef.current.goForward()}
                    className="relative z-[60] no-drag p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground transition-colors"
                >
                    <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                    type="button"
                    title="刷新"
                    onClick={() => webviewRef.current?.reload()}
                    className="relative z-[60] no-drag p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground transition-colors"
                >
                    <RotateCw className="w-3.5 h-3.5" />
                </button>
                <button
                    type="button"
                    title="回到 ChatGPT"
                    onClick={() => navigateTo(DEFAULT_SIDE_WEB_URL)}
                    className="relative z-[60] no-drag p-1 rounded hover:bg-black/10 dark:hover:bg-white/10 text-muted-foreground hover:text-foreground transition-colors"
                >
                    <Home className="w-3.5 h-3.5" />
                </button>
                <form
                    className="relative z-[60] no-drag flex-1 min-w-0 ml-1"
                    onSubmit={(e) => {
                        e.preventDefault();
                        navigateTo(urlInput);
                    }}
                >
                    <input
                        type="text"
                        value={urlInput}
                        onChange={(e) => setUrlInput(e.target.value)}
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
