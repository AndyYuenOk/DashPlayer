const layout = 'components/srt-layout/';

module.exports = function adaptLayout(c, edit) {
    if (c.chatgptPanel) edit(layout + 'Layout.tsx', ({imports, tag, one, ts, variable, replace, after}) => {
        imports.push("import SideWebPane from '@/custom/chatgpt/SideWebPane';");
        imports.push("import type { ImperativePanelGroupHandle } from 'react-resizable-panels';");
        for (const [key, size] of [['oa', 50], ['ob', 25]]) {
            const arg = one(key, n => ts.isStringLiteral(n) && n.text === 'split-size-' + key);
            replace(arg, "'custom-split-size-" + key + "'");
            replace(arg.parent.arguments[1], String(size));
            if (key === 'ob') after(variable('sizeOb').parent.parent, "\nconst [sizeOc, setSizeOc] = useLocalStorage<number>('custom-split-size-oc', 25);");
        }
        const panel = tag('Subtitle').parent;
        const handle = one('字幕分隔条', n => ts.isJsxElement(n) && n.openingElement.tagName.getText() === 'ResizableHandle', panel.parent);
        after(panel, handle.getText() + '<ResizablePanel className="relative overflow-hidden" defaultSize={sizeOc} onResize={setSizeOc}><SideWebPane /></ResizablePanel>');
        const horizontalGroup = one('横向布局组', n => ts.isJsxOpeningElement(n)
            && n.tagName.getText() === 'ResizablePanelGroup' && n.attributes.properties.some(attr =>
                ts.isJsxAttribute(attr) && attr.name.getText() === 'direction'
                && (attr.initializer?.expression ?? attr.initializer)?.text === 'horizontal'));
        after(horizontalGroup.tagName, ' ref={horizontalGroupRef}');
        const rootRef = variable('rootContainerRef');
        after(rootRef.parent.parent, `
    const horizontalGroupRef = useRef<ImperativePanelGroupHandle>(null);
    const restoreLayout = () => {
        horizontalGroupRef.current?.setLayout([50, 20, 30]);
    };`);
        after(tag('MainSubtitle').tagName, ' onRestoreLayout={restoreLayout}');
    });
    edit(layout + 'SideSentence.tsx', ({ts, one, variable, before, replace, imports}) => {
        imports.push("import { useCorrection } from '@/custom/cloud/corrections';");
        before(variable('translationKey').parent.parent, 'const corrected = useCorrection(sentence);\n');
        replace(one('侧栏字幕', n => ts.isPropertyAccessExpression(n) && n.getText() === 'sentence.struct'), '(corrected ?? sentence).struct');
    });
    function correctedLine({ts, one, variable, attribute, replace, tag, after, imports}, component = 'TranslatableLine') {
        imports.push("import { useCorrection } from '@/custom/cloud/corrections';");
        after(variable('sentence').parent.parent, '\n    const corrected = useCorrection(sentence);');
        replace(attribute(tag(component), 'sentence').initializer, '{corrected ?? sentence}');
        replace(one('原文可见性', n => ts.isPropertyAccessExpression(n) && n.getText() === 'sentence.text'), 'corrected?.text ?? sentence.text');
    }
    edit('components/subtitles/SubtitleStack.tsx', context => correctedLine(context, 'FullscreenTranslatableLine'));
    edit(layout + 'MainSubtitle.tsx', context => {
        correctedLine(context);
        const {ts, one, attribute, addParameter, replace, tag, after, imports, removeImport} = context;
        imports.push("import CloudButton from '@/custom/cloud/CloudButton';");
        imports.push("import { correctionKey } from '@/custom/cloud/corrections';");
        removeImport('@/fronted/features/player/components/captionCardShell', 'CAPTION_CARD_ANCHOR_CLASS');
        imports.push("import ControlButton from '../ControlButton';");
        imports.push("import { SUBTITLE_TOOL_CURSOR } from '@/custom/player/subtitleToolbar';");
        let layoutActions = '<ControlButton toolbar />';
        if (c.chatgptPanel) {
            imports.push("import RestoreLayoutButton from '@/custom/player/RestoreLayoutButton';");
            addParameter('MainSubtitle', '{ onRestoreLayout }: { onRestoreLayout?: () => void } = {}');
            layoutActions = '{onRestoreLayout && <RestoreLayoutButton onClick={onRestoreLayout} />}\n                            ' + layoutActions;
        }
        let actions = layoutActions + '<CloudButton key={correctionKey(sentence)} sentence={sentence} text={corrected?.text ?? sentence.text} />';
        if (c.chatgptPanel && c.subtitleSend) {
            imports.push("import SendToGptButton from '@/custom/chatgpt/SendToGptButton';");
            actions += '<SendToGptButton text={corrected?.text || sentence.textZH || ""} />';
        }
        after(tag('LearningModeButton'), actions);
        replace(one('空字幕操作区', n => ts.isJsxSelfClosingElement(n)
            && n.tagName.getText() === 'div' && n.attributes.properties.length === 1
            && n.attributes.properties[0].initializer?.text === 'w-full h-full'),
            '<div className="w-full h-full flex items-end justify-end"><div className={cn(CAPTION_CARD_CLASS, SUBTITLE_TOOL_CURSOR)}>' + layoutActions + '</div></div>');
        imports.push("import PlaybackModeBar from '@/custom/player/PlaybackModeBar';");
        const div = (label, marker, scope) => one(label, n => ts.isJsxOpeningElement(n)
            && n.tagName.getText() === 'div' && n.getText().includes(marker), scope);
        const root = div('主字幕容器', 'relative flex flex-col w-full h-full items-center');
        replace(attribute(root, 'className').initializer,
            '"relative flex flex-col w-full h-full items-center text-center text-textColor select-none overflow-hidden"');
        // 顶部/底部弹性占位及其注释一并移除：注释是独立的 JsxExpression 子节点，
        // 仅删 div 会留下孤立注释，因此把「注释 + div」两个相邻子节点一起清空。
        const children = root.parent.children;
        const clear = (spacer) => {
            const i = children.indexOf(spacer);
            const comment = children[i - 1];
            const targets = ts.isJsxExpression(comment) && /占位/.test(comment.getText()) ? [comment, spacer] : [spacer];
            for (const t of targets) replace(t, '');
        };
        for (const flex of ['flex-[2]', 'flex-[3]']) {
            clear(one('字幕占位 ' + flex, n => ts.isJsxSelfClosingElement(n) && n.tagName.getText() === 'div'
                && n.getText().includes(flex), root.parent));
        }
        const content = div('字幕内容区', 'flex flex-col justify-start items-center gap-1.5', root.parent);
        replace(attribute(content, 'className').initializer,
            '"flex-1 min-h-0 w-full overflow-y-auto flex flex-col justify-center items-center gap-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"');
        const row = div('字幕操作栏', 'CAPTION_CARD_ANCHOR_CLASS', root.parent);
        replace(attribute(row, 'className').initializer, '{cn("@container/bar z-20 w-full shrink-0 pointer-events-auto flex flex-wrap items-end justify-end gap-1.5", SUBTITLE_TOOL_CURSOR)}');
        after(row, '<PlaybackModeBar />');
    });
};
