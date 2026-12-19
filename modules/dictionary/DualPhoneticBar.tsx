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

const BUTTON_CLASS = 'inline-flex min-w-0 max-w-full items-center gap-1 hover:text-foreground transition-colors cursor-pointer';

/** 双音标共用按钮，未标注口音的音标默认播放美音。 */
const DualPhoneticBar: React.FC<DualPhoneticBarProps> = ({ word, phonetic }) => {
    const { uk, us, fallback } = parseDualPhonetics(phonetic);
    if (!uk && !us && !fallback) return null;

    function button(accent: 'uk' | 'us', value: string, label?: string) {
        const pronounce = () => { void playYoudaoAudio(word, accent); };
        return (
            <button
                type="button"
                onMouseEnter={pronounce}
                onClick={(event) => {
                    event.stopPropagation();
                    pronounce();
                }}
                className={BUTTON_CLASS}
                title={label ? `播放${label}音` : '播放有道美音'}
            >
                {label && <span className="font-sans text-xs">{label}</span>}
                <span className="min-w-0 break-words">{label ? `/${value}/` : value}</span>
                <Volume2 className="w-3.5 h-3.5 shrink-0" />
            </button>
        );
    }

    return (
        <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 px-5 pb-2 text-[13px] font-mono text-muted-foreground/85 select-none">
            {fallback && button('us', fallback)}
            {uk && button('uk', uk, '英')}
            {us && button('us', us, '美')}
        </div>
    );
};

export default DualPhoneticBar;
