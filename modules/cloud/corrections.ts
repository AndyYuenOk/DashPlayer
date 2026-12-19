import { useMemo, useSyncExternalStore } from 'react';
import type { Sentence } from '@/common/types/SentenceC';
import { correctedTokens } from '../player/contractions';

const event = 'dashplayer:sentence-edited';
function subscribe(notify: () => void) {
    window.addEventListener(event, notify);
    return () => window.removeEventListener(event, notify);
}
export function correctionKey(sentence: Sentence) {
    return 'dash:correction:' + JSON.stringify([sentence.fileHash, sentence.index, sentence.start, sentence.text]);
}
export function saveCorrection(sentence: Sentence, text: string) {
    const key = correctionKey(sentence);
    if (text.trim() && text !== sentence.text) localStorage.setItem(key, text.trim());
    else localStorage.removeItem(key);
    window.dispatchEvent(new Event(event));
}
export function useCorrection(sentence: Sentence | null | undefined) {
    const key = sentence && correctionKey(sentence);
    const text = useSyncExternalStore(subscribe, () => {
        try { return key ? localStorage.getItem(key) : null; } catch { return null; }
    });
    return useMemo(() => {
        if (!text || !sentence) return sentence;
        return { ...sentence, text, struct: correctedTokens(text) };
    }, [sentence, text]);
}
