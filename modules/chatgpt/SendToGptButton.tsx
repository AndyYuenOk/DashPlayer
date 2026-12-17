import React, { useState } from 'react';
import { AlertCircle, Check, Send } from 'lucide-react';
import { cn } from '@/fronted/lib/utils';
import { sendTextToChatGpt, shouldSubmitSubtitle } from './sideWebBridge';

/**
 * 根据当前字幕提示追加或提交操作，接收可选按钮样式，阻止点击触发字幕跳转。
 */
const SendToGptButton: React.FC<{ text: string; className?: string }> = ({ text, className }) => {
    const [status, setStatus] = useState<'idle' | 'done' | 'error'>('idle');
    const action = shouldSubmitSubtitle(text) ? '追加字幕并提交' : '追加字幕，暂不提交';

    /** 阻止按钮点击冒泡，并短暂显示本次写入或提交的结果。 */
    const handleSend = async (e: React.MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        const res = await sendTextToChatGpt(text);
        setStatus(res.ok ? 'done' : 'error');
        window.setTimeout(() => setStatus('idle'), 1500);
    };

    return (
        <button
            type="button"
            title={status === 'error' ? '操作未完成，请检查输入框和发送按钮' : action}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => { void handleSend(e); }}
            className={cn(
                'shrink-0 self-center p-1.5 rounded-md transition-all duration-150',
                'opacity-45 group-hover:opacity-100 hover:bg-black/10 dark:hover:bg-white/10',
                status === 'done' && 'opacity-100 text-emerald-600 dark:text-emerald-400',
                status === 'error' && 'opacity-100 text-rose-600 dark:text-rose-400',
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
