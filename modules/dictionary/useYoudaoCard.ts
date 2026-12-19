import { useEffect, useState } from 'react';
import type { useDictionaryCard } from '@/fronted/features/player/dictionaryStore';
import type { OpenAIDictionaryResult } from '@/common/types/DictionaryResult';
import { fetchYoudaoDictionary } from './youdaoDict';

export function useYoudaoCard(word: string): ReturnType<typeof useDictionaryCard> {
    const [entry, setEntry] = useState<OpenAIDictionaryResult | null>(null);
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState(false);
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        let active = true;
        setBusy(true);
        setError(false);
        fetchYoudaoDictionary(word, revision > 0).then(result => {
            if (!active) return;
            if (result) setEntry(result);
            else setError(true);
        }).catch(() => { if (active) setError(true); })
            .finally(() => { if (active) setBusy(false); });
        return () => { active = false; };
    }, [word, revision]);
    return {
        card: entry ? { entry, provider: null, context: null } : undefined,
        progress: undefined, busy, error, refresh: () => setRevision(n => n + 1),
    };
}
