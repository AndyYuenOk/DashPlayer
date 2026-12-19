import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Send } from 'lucide-react';
import { cn } from '@/fronted/lib/utils';
import {
    CAPTION_CARD_BUTTON_CLASS,
    CAPTION_CARD_IDLE_CLASS,
    captionCardActiveClass,
} from '@/fronted/features/player/components/captionCardShell';
import { sendTextToChatGpt, shouldSubmitSubtitle } from './sideWebBridge';

/**
 * 根据当前字幕提示追加或提交操作，接收可选按钮样式，阻止点击触发字幕跳转。
 */
const SendToGptButton: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
    const [status, setStatus] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
    const [errorReason, setErrorReason] = useState('');
    const action = shouldSubmitSubtitle(text) ? '追加字幕并提交' : '追加字幕，暂不提交';
    const sending = status === 'sending';

    useEffect(() => {
        if (status !== 'done' && status !== 'error') return;
        const timer = window.setTimeout(() => setStatus('idle'), 1500);
        return () => window.clearTimeout(timer);
    }, [status]);

    /** 阻止按钮点击冒泡，并短暂显示本次写入或提交的结果。 */
    const handleSend = async (e: React.MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        setStatus('sending');
        const res = await sendTextToChatGpt(text);
        setStatus(res.ok ? 'done' : 'error');
        if (!res.ok) setErrorReason(res.reason === 'page-changed' ? '页面已切换，请检查原对话和草稿' : res.reason ?? '操作未完成');
    };

    return (
        <button
            type="button"
            disabled={sending}
            aria-busy={sending}
            aria-label={action}
            title={status === 'error' ? errorReason : action}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => { void handleSend(e); }}
            className={cn(
                CAPTION_CARD_BUTTON_CLASS,
                CAPTION_CARD_IDLE_CLASS,
                'disabled:opacity-50 disabled:cursor-wait',
                status === 'done' && captionCardActiveClass('emerald'),
                status === 'error' && 'text-rose-600 dark:text-rose-400 bg-rose-100 dark:bg-rose-950/60',
                className
            )}
        >
            {status === 'done' ? (
                <Check className="w-3.5 h-3.5" />
            ) : status === 'error' ? (
                <AlertCircle className="w-3.5 h-3.5" />
            ) : (
                <Send className="w-3.5 h-3.5" />
            )}
        </button>
    );
};

export default SendToGptButton;
