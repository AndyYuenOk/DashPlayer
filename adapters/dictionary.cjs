/** 在查词、刷新和朗读入口复用独立词典模块，保留上游收藏和弹窗行为。 */
module.exports = function dictionaryAdapters(c, edit) {
    if (!c.youdaoDictionary) return;
    const dir = 'src/fronted/features/player/components/translatable-line/';
    const audio = "import { playYoudaoUsAudio } from '@/custom/dictionary/youdaoDict';";
    edit('src/fronted/components/shared/common/Playable.tsx', ({ts, one, replace, imports}) => {
        imports.push(audio);
        const action = one('朗读', n => ts.isTryStatement(n) && n.tryBlock.getText().includes('getTtsUrl'));
        replace(action.tryBlock, '{ await playYoudaoUsAudio(str); }');
    });
    edit(dir + 'word.tsx', ({ts, one, variable, call, replace, before, imports}) => {
        imports.push("import { fetchYoudaoDictionary, playYoudaoUsAudio } from '@/custom/dictionary/youdaoDict';");
        const query = call('useSWR');
        replace(one('查词键', n => ts.isStringLiteral(n) && n.text === 'ai-trans/word', query), "'youdao-trans/word'");
        replace(query.arguments[1], '([, wordParam]) => fetchYoudaoDictionary(wordParam as string)');
        const refresh = variable('handleRefresh');
        replace(call('playerApi.translateWord', refresh), 'fetchYoudaoDictionary(original, true)');
        for (const name of ['requestId', 'isOpenAIDictionary']) {
            replace(one(name, n => ts.isVariableDeclaration(n) && n.name.getText() === name, refresh).parent.parent, '');
        }
        for (const method of ['startRequest','setFinalResult']) {
            const calls = [];
            /** 仅清理刷新逻辑内的流式请求，避免影响其他词典操作。 */
            function visit(n) {
                if (ts.isCallExpression(n) && n.expression.getText() === 'useDictionaryStream.getState().' + method) calls.push(n);
                ts.forEachChild(n, visit);
            }
            visit(refresh);
            if (calls.length !== (method === 'startRequest' ? 1 : 2)) throw Error('词典刷新流程发生变化');
            for (const node of calls) replace(node.parent, '');
        }
        replace(variable('dictionaryEntry').parent.parent, '');
        for (const [name,value] of [['openaiStreamingData','null'], ['isStreaming','false']]) {
            replace(one(name, n => ts.isJsxAttribute(n) && n.name.getText() === name).initializer, '{' + value + '}');
        }
        const play = variable('playWordAudio');
        replace(one('单词朗读', ts.isTryStatement, play).tryBlock, '{ await playYoudaoUsAudio(word); }');
        if (c.autoPronunciation) before(play.parent.parent, 'useEffect(() => { if (pop && hovered) void playYoudaoUsAudio(word); }, [pop, hovered, word]);\n');
    });
    if (c.dualPhonetic) {
        edit(dir + 'openai-word-pop.tsx', ({ts, one, after, replace, imports}) => {
            // 双音标已有独立发音按钮，只隐藏词头的重复图标。
            const title = one('词头朗读', n => ts.isJsxElement(n)
                && n.openingElement.tagName.getText() === 'Playable'
                && n.children.some(child => ts.isJsxExpression(child) && child.expression?.getText() === 'data.word'));
            after(title.openingElement.tagName, ' showIcon={false}');
            imports.push("import DualPhoneticBar from '@/custom/dictionary/DualPhoneticBar';");
            const row = one('音标行', n => ts.isJsxExpression(n) && n.expression?.left?.getText() === 'phonetic');
            replace(row, '<DualPhoneticBar word={data.word} phonetic={phonetic} />');
        });
        edit('src/fronted/lib/phonetic.ts', ({variable, before}) => {
            const body = variable('formatPhonetic').initializer.body;
            before(body.statements[0], "if (value?.includes('/')) return value.trim();\n");
        });
    }
};
