import type { OpenAIDictionaryDefinition, OpenAIDictionaryResult } from '@/common/types/DictionaryResult';

/** 有道词典嵌套释义条目结构（`jsonapi` 返回）。 */
interface YoudaoNestedTr {
    l?: {
        i?: string | string[];
    };
}

/** 有道词典 JSON 接口响应中的释义条目结构（同时兼容扁平与嵌套两种形态）。 */
interface YoudaoTrItem {
    pos?: string;
    tran?: string;
    tr?: YoudaoNestedTr[];
}

/** 有道词典词条结构。 */
interface YoudaoEcWordEntry {
    usphone?: string;
    ukphone?: string;
    'return-phrase'?: string | { l?: { i?: string } };
    trs?: YoudaoTrItem[];
}

/** 有道词典网络释义条目结构（作为 `ec` 缺失时的兜底）。 */
interface YoudaoWebTranslation {
    trans?: Array<{ value?: string }>;
}

/** 有道词典 `jsonapi` 返回结构。 */
interface YoudaoJsonApiResponse {
    ec?: {
        exam_type?: string[];
        word?: YoudaoEcWordEntry | YoudaoEcWordEntry[];
    };
    web_trans?: {
        'web-translation'?: YoudaoWebTranslation[];
    };
}

let currentAudio: HTMLAudioElement | null = null;
const CACHE_LIMIT = 256;
const dictCache = new Map<string, OpenAIDictionaryResult>();
const pending = new Map<string, { promise: Promise<OpenAIDictionaryResult | null>; refresh: boolean }>();

function releaseAudio(audio: HTMLAudioElement) {
    if (currentAudio !== audio) return;
    currentAudio = null;
    audio.onended = audio.onerror = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
}

/**
 * 清理单词首尾标点，保留连字符与撇号以便有道词典准确匹配。
 */
function normalizeQueryWord(rawWord: string): string {
    const word = rawWord.trim();
    return word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || word;
}

/**
 * 从有道释义文本中拆分前置词性（如 `"n. 鬼怪"` → `pos="n."`, `meaning="鬼怪"`）。
 */
function splitPosAndMeaning(rawText: string): { partOfSpeech: string; meaning: string } {
    const trimmed = rawText.trim();
    const match = trimmed.match(/^([a-zA-Z]+(?:\.[a-zA-Z]+)*\.)\s+(.+)$/);
    if (match) {
        return { partOfSpeech: match[1], meaning: match[2].trim() };
    }
    return { partOfSpeech: '', meaning: trimmed };
}

/**
 * 从 `ec.word` 中提取所有可用释义，同时兼容扁平 `pos/tran` 与嵌套 `tr[].l.i` 结构。
 */
function extractEcDefinitions(trs: YoudaoTrItem[] = []): OpenAIDictionaryDefinition[] {
    const definitions: OpenAIDictionaryDefinition[] = [];
    for (const item of trs) {
        if (item.tran) {
            definitions.push({ partOfSpeech: item.pos ?? '', meaning: item.tran, examples: [] });
            continue;
        }
        for (const nested of item.tr ?? []) {
            const rawLines = nested.l?.i;
            for (const line of Array.isArray(rawLines) ? rawLines : [rawLines]) {
                if (line?.trim()) definitions.push({ ...splitPosAndMeaning(line), examples: [] });
            }
        }
    }
    return definitions;
}

/**
 * 播放有道语音（支持英音 `uk` / `type=1` 与美音 `us` / `type=2`）。
 *
 * 会在播放前停止上一条未播完的音频，避免快速划词时多个发音重叠。
 *
 * @param rawText 目标英文单词或例句。
 * @param accent 口音类型，默认美音 `'us'`。
 */
export async function playYoudaoAudio(rawText: string, accent: 'uk' | 'us' = 'us'): Promise<void> {
    const trimmed = rawText.trim();
    if (!trimmed) {
        return;
    }

    const isSentence = /\s/.test(trimmed);
    const query = isSentence ? trimmed : normalizeQueryWord(trimmed);

    if (currentAudio) releaseAudio(currentAudio);

    const type = accent === 'uk' ? 1 : 2;
    const url = isSentence
        ? `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(query)}&le=eng`
        : `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(query)}&type=${type}`;
    const audio = new Audio(url);
    currentAudio = audio;
    audio.onended = audio.onerror = () => releaseAudio(audio);
    try {
        await audio.play();
    } catch {
        releaseAudio(audio);
    }
}

/**
 * 查询有道词典释义并转换为播放器单词卡统一的 `OpenAIDictionaryResult` 结构。
 *
 * @param rawWord 目标单词。
 * @param forceRefresh 为 `true` 时跳过内存缓存重新请求。
 * @returns 单词卡数据结构；未查到有效释义时返回 `null`。
 */
export async function fetchYoudaoDictionary(
    rawWord: string,
    forceRefresh = false
): Promise<OpenAIDictionaryResult | null> {
    const word = normalizeQueryWord(rawWord);
    if (!word) {
        return null;
    }

    const key = word.toLowerCase();
    const running = pending.get(key);
    if (running && (!forceRefresh || running.refresh)) return running.promise;

    const cached = dictCache.get(key);
    if (!forceRefresh && cached) {
        dictCache.delete(key);
        dictCache.set(key, cached);
        return cached;
    }

    // 刷新可取代普通请求。仅最新请求能更新缓存或移除在途记录。
    const promise = requestDictionary(word);
    pending.set(key, { promise, refresh: forceRefresh });
    try {
        const result = await promise;
        if (pending.get(key)?.promise === promise) {
            dictCache.delete(key);
            if (result) dictCache.set(key, result);
            if (dictCache.size > CACHE_LIMIT) {
                const oldest = dictCache.keys().next().value;
                if (oldest !== undefined) dictCache.delete(oldest);
            }
        }
        return result;
    } finally {
        if (pending.get(key)?.promise === promise) pending.delete(key);
    }
}

async function requestDictionary(word: string): Promise<OpenAIDictionaryResult | null> {
    const endpoint = `https://dict.youdao.com/jsonapi?q=${encodeURIComponent(word)}`;
    const response = await fetch(endpoint);
    if (!response.ok) {
        throw new Error(`Youdao request failed: ${response.status}`);
    }

    const data = (await response.json()) as YoudaoJsonApiResponse;
    const rawEcWord = data.ec?.word;
    const ecEntry = Array.isArray(rawEcWord) ? rawEcWord[0] : rawEcWord;

    const uk = ecEntry?.ukphone?.trim() || '';
    const us = ecEntry?.usphone?.trim() || '';
    const phoneticParts: string[] = [];
    if (uk) phoneticParts.push(`英 /${uk}/`);
    if (us) phoneticParts.push(`美 /${us}/`);
    const phonetic = phoneticParts.join('  ');

    const definitions = extractEcDefinitions(ecEntry?.trs);

    // 若简明英汉词典未命中（如极生僻词/专有名词），回退到网络释义
    if (definitions.length === 0) {
        const webMeaning = (data.web_trans?.['web-translation']?.[0]?.trans ?? [])
            .map((t) => t.value?.trim())
            .filter((v): v is string => !!v)
            .slice(0, 4)
            .join('；');
        if (!webMeaning) return null;
        definitions.push({ partOfSpeech: '网络', meaning: webMeaning, examples: [] });
    }

    const returnPhrase = ecEntry?.['return-phrase'];
    const displayWord = typeof returnPhrase === 'string'
        ? returnPhrase
        : returnPhrase?.l?.i || word;

    return {
        word: displayWord || word,
        phonetic,
        definitions,
        tags: data.ec?.exam_type?.slice(0, 4),
    };
}
