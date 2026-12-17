import React from 'react';
import { Volume2 } from 'lucide-react';
import { formatPhonetic } from '@/fronted/lib/phonetic';
import { playYoudaoAudio } from './youdaoDict';

interface DualPhoneticBarProps {
    word: string;
    phonetic?: string;
}

/**
 * 从合并音标串（如 `英 /stɒp/  美 /stɑːp/`）中拆出英音与美音。
 */
function parseDualPhonetics(raw: string | undefined): { uk?: string; us?: string; fallback?: string } {
    if (!raw || !raw.trim()) {
        return {};
    }
    const ukMatch = raw.match(/英\s*\/([^/]+)\//);
    const usMatch = raw.match(/美\s*\/([^/]+)\//);
    if (ukMatch || usMatch) {
        return {
            uk: ukMatch?.[1]?.trim(),
            us: usMatch?.[1]?.trim(),
        };
    }
    const formatted = formatPhonetic(raw);
    return formatted ? { fallback: formatted } : {};
}

/**
 * 单词弹窗音标栏：同时展示英音与美音音标及对应喇叭按钮，点击分别播放有道英音/美音。
 */
const DualPhoneticBar: React.FC<DualPhoneticBarProps> = ({ word, phonetic }) => {
    const { uk, us, fallback } = parseDualPhonetics(phonetic);

    if (!uk && !us && !fallback) {
        return null;
    }

    if (fallback && !uk && !us) {
        return (
            <button
                type="button"
                onClick={(e) => {
                    e.stopPropagation();
                    void playYoudaoAudio(word, 'us');
                }}
                className="mt-1 inline-flex items-center gap-1 text-sm font-mono text-muted-foreground/85 hover:text-foreground transition-colors cursor-pointer"
                title="播放有道美音"
            >
                <span>{fallback}</span>
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
            </button>
        );
    }

    return (
        <div className="mt-1 flex flex-wrap items-center gap-3 text-[13px] font-mono text-muted-foreground/85 select-none">
            {uk && (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        void playYoudaoAudio(word, 'uk');
                    }}
                    className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer"
                    title="播放英音"
                >
                    <span className="font-sans text-xs">英</span>
                    <span>{`/${uk}/`}</span>
                    <Volume2 className="w-3.5 h-3.5 shrink-0" />
                </button>
            )}
            {us && (
                <button
                    type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        void playYoudaoAudio(word, 'us');
                    }}
                    className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer"
                    title="播放美音"
                >
                    <span className="font-sans text-xs">美</span>
                    <span>{`/${us}/`}</span>
                    <Volume2 className="w-3.5 h-3.5 shrink-0" />
                </button>
            )}
        </div>
    );
};

export default DualPhoneticBar;
