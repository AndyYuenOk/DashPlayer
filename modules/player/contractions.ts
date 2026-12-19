import type { SentenceStruct } from '@/common/types/SentenceStruct';

const apostrophe = /^[’'ʼ]$/u;
const suffix = /^(?:[’'ʼ](?:s|m|d|re|ll|ve|t)|n[’'ʼ]t)$/iu;

/** 紧邻的撇号可连接人名等词。带空格时只接受缩写后缀，避免吞掉下一段引文。 */
function joinedEnding(gap: string, word: string, following: string): string | undefined {
    if (apostrophe.test(gap)) return gap + word;
    if (!gap && /^[’'ʼ]\p{L}+$/u.test(word)) return word;
    // 例如 said 's' 中的 s 有独立的闭引号，I'd've 中的撇号仍连接下一个词。
    if (/^\s/u.test(gap) && /^[’'ʼ](?!\p{L})/u.test(following)) return;
    const ending = gap.trim() + word;
    if (/^\s*[’'ʼ]?\s*$/u.test(gap) && suffix.test(ending)) return ending;
}

/** 合并显示和查词，保留上游按原文计算的起点和长度。 */
export function mergeContractions(parts: SentenceStruct, source: string): SentenceStruct {
    if (!/[’'ʼ]/u.test(source)) return parts;
    const result: SentenceStruct = [];
    let last = -1;
    for (const part of parts) {
        const previous = result[last];
        const end = part.start + part.length;
        if (part.kind === 'word' && previous?.kind === 'word' && part.start >= previous.start + previous.length
            && source.slice(part.start, end) === part.text) {
            const gap = source.slice(previous.start + previous.length, part.start);
            const ending = joinedEnding(gap, part.text, source.slice(end, end + 2));
            if (ending) {
                const text = previous.text + ending;
                result[last] = { ...previous, text, length: end - previous.start, lemma: text.toLowerCase() };
                result.length = last + 1;
                continue;
            }
        }
        if (part.kind === 'word') last = source.slice(part.start, end) === part.text ? result.length : -1;
        else if (!/^[\s’'ʼ]+$/u.test(part.text)) last = -1;
        result.push(part);
    }
    return result;
}

/** 本机修正不会经过后端分析，按原文保留空白、标点及词的位置。 */
export function correctedTokens(source: string): SentenceStruct {
    return Array.from(source.matchAll(/[\p{L}\p{N}]+(?:[-’'ʼ][\p{L}\p{N}]+)*|[^\p{L}\p{N}]+/gu), match => {
        const text = match[0];
        const span = { text, start: match.index, length: text.length };
        return /^[\p{L}\p{N}]/u.test(text)
            ? { ...span, kind: 'word', lemma: text.toLowerCase(), pos: 'X' }
            : { ...span, kind: 'text' };
    });
}
