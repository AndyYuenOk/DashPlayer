import type {
    OpenAIDictionaryDefinition,
    OpenAIDictionaryExample,
    OpenAIDictionaryResult,
} from '@/common/types/DictionaryResult';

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

/** 有道词典双语例句条目结构。 */
interface YoudaoSentencePair {
    sentence?: string;
    'sentence-translation'?: string;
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
    blng_sents_part?: {
        'sentence-pair'?: YoudaoSentencePair[];
    };
    web_trans?: {
        'web-translation'?: YoudaoWebTranslation[];
    };
}

let currentAudio: HTMLAudioElement | null = null;
const dictCache = new Map<string, OpenAIDictionaryResult>();

/**
 * 清理单词首尾标点，保留连字符与撇号以便有道词典准确匹配。
 */
function normalizeQueryWord(rawWord: string): string {
    return rawWord.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') || rawWord.trim();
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
function extractEcDefinitions(
    trs: YoudaoTrItem[] | undefined,
    examples: OpenAIDictionaryExample[]
): OpenAIDictionaryDefinition[] {
    const definitions: OpenAIDictionaryDefinition[] = [];
    for (const item of trs ?? []) {
        if (item.tran) {
            definitions.push({
                partOfSpeech: item.pos ?? '',
                meaning: item.tran,
                examples: definitions.length === 0 ? examples : [],
            });
            continue;
        }
        for (const nested of item.tr ?? []) {
            const rawLines = nested.l?.i;
            const lines = Array.isArray(rawLines) ? rawLines : rawLines ? [rawLines] : [];
            for (const line of lines) {
                if (!line || !line.trim()) {
                    continue;
                }
                const parsed = splitPosAndMeaning(line);
                definitions.push({
                    partOfSpeech: parsed.partOfSpeech,
                    meaning: parsed.meaning,
                    examples: definitions.length === 0 ? examples : [],
                });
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
    if (!query) {
        return;
    }

    if (currentAudio) {
        currentAudio.pause();
        currentAudio.currentTime = 0;
        currentAudio = null;
    }

    const type = accent === 'uk' ? 1 : 2;
    const url = isSentence
        ? `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(query)}&le=eng`
        : `https://dict.youdao.com/dictvoice?audio=${encodeURIComponent(query)}&type=${type}`;
    const audio = new Audio(url);
    currentAudio = audio;
    try {
        await audio.play();
    } catch {
        // 自动播放策略或快速切换中断时静默忽略
    }
}

/**
 * 立即播放有道美式发音（`type=2`）。
 *
 * @param rawText 目标英文单词或例句。
 */
export async function playYoudaoUsAudio(rawText: string): Promise<void> {
    return playYoudaoAudio(rawText, 'us');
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

    const cacheKey = word.toLowerCase();
    if (!forceRefresh && dictCache.has(cacheKey)) {
        return dictCache.get(cacheKey) ?? null;
    }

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

    const examples: OpenAIDictionaryExample[] = (data.blng_sents_part?.['sentence-pair'] ?? [])
        .slice(0, 2)
        .filter((item) => !!item.sentence)
        .map((item) => ({
            sentence: item.sentence ?? '',
            translation: item['sentence-translation'] ?? '',
        }));

    let definitions = extractEcDefinitions(ecEntry?.trs, examples);

    // 若简明英汉词典未命中（如极生僻词/专有名词），回退到网络释义
    if (definitions.length === 0) {
        const webMeaning = (data.web_trans?.['web-translation']?.[0]?.trans ?? [])
            .map((t) => t.value?.trim())
            .filter((v): v is string => !!v)
            .slice(0, 4)
            .join('；');
        if (webMeaning) {
            definitions = [{
                partOfSpeech: '网络',
                meaning: webMeaning,
                examples,
            }];
        }
    }

    if (definitions.length === 0) {
        return null;
    }

    const returnPhrase = ecEntry?.['return-phrase'];
    const displayWord = typeof returnPhrase === 'string'
        ? returnPhrase
        : returnPhrase?.l?.i || word;

    const result: OpenAIDictionaryResult = {
        word: displayWord || word,
        phonetic,
        definitions,
        tags: data.ec?.exam_type?.slice(0, 4),
    };

    dictCache.set(cacheKey, result);
    return result;
}
