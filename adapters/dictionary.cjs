const audioModule = '@/fronted/infrastructure/audio/AudioPlayer';
const dir = 'src/fronted/features/player/components/translatable-line/';

/** 使用独立词典替换查询和刷新，保留单词收藏、加载和失败反馈。 */
module.exports = function dictionaryAdapters(c, edit) {
    if (!c.youdaoDictionary) return;
    edit('src/fronted/components/shared/common/Playable.tsx', ({ts, one, variable, removeImport, replace, imports}) => {
        removeImport(audioModule);
        imports.push("import { playYoudaoAudio } from '@/custom/dictionary/youdaoDict';");
        const action = one('朗读', ts.isTryStatement, variable('playSound'));
        replace(action.tryBlock, '{ await playYoudaoAudio(str); }');
    });
    edit(dir + 'word.tsx', ({ts, one, variable, removeImport, replace, before, imports}) => {
        removeImport(audioModule);
        imports.push("import { playYoudaoAudio } from '@/custom/dictionary/youdaoDict';");
        const play = variable('playWordAudio');
        replace(one('单词朗读', ts.isTryStatement, play).tryBlock, '{ await playYoudaoAudio(word); }');
        if (c.autoPronunciation) before(play.parent.parent, 'useEffect(() => { if (pop && hovered) void playYoudaoAudio(word); }, [pop, hovered, word]);\n');
    });
    edit(dir + 'openai-word-pop.tsx', ({ts, one, tag, call, attribute, removeImport, after, replace, imports}) => {
        removeImport('../../dictionaryStore');
        imports.push("import { useYoudaoCard } from '@/custom/dictionary/useYoudaoCard';");
        replace(call('useDictionaryCard'), 'useYoudaoCard(token.text)');
        // 有道词条可直接刷新，无需显示上游的 AI 配置提示。
        replace(one('刷新入口', n => ts.isParenthesizedExpression(n) && n.getText() === '(canGenerate || error)'), 'true');
        replace(one('配置提示', n => ts.isJsxExpression(n) && n.expression?.left?.getText() === 'card && !canGenerate && entry && !error'), '');
        if (!c.dualPhonetic) return;
        const playable = tag('Playable');
        after(playable.tagName, ' showIcon={false}');
        const title = attribute(playable.parent.parent.openingElement, 'className').initializer;
        replace(title, JSON.stringify(title.text.replace('truncate', 'break-words')));
        imports.push("import DualPhoneticBar from '@/custom/dictionary/DualPhoneticBar';");
        const row = one('音标行', n => ts.isJsxExpression(n) && n.expression?.left?.getText() === 'phonetic');
        replace(row, '');
        after(tag('header').parent, '\n            <DualPhoneticBar word={headword} phonetic={phonetic} />');
    });
    edit(dir + 'translatable-theme.tsx', resizeCard);
    if (c.dualPhonetic) {
        edit('src/fronted/lib/phonetic.ts', ({variable, before}) => {
            const body = variable('formatPhonetic').initializer.body;
            before(body.statements[0], "if (value?.includes('/')) return value.trim();\n");
        });
    }
};

function resizeCard({ts, one, replace}) {
    const style = one('弹窗卡片高度', n => ts.isStringLiteral(n) && n.text.includes('w-[440px]') && n.text.includes('h-[380px]'));
    replace(style, JSON.stringify(style.text.replace('h-[380px]', 'h-auto')));
}
