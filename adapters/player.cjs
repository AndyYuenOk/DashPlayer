/** 按播放器组件和回调定位插入点，保留上游控制条与分隔条样式。 */
module.exports = function playerAdapters(c, edit) {
    const player = 'src/fronted/features/player/';
    const layout = player + 'components/srt-layout/';
    if (c.chatgptPanel) edit(layout + 'Layout.tsx', ({imports, tag, one, ts, replace, after}) => {
        imports.push("import SideWebPane from '@/custom/chatgpt/SideWebPane';");
        for (const [key, size] of [['oa', 50], ['ob', 25]]) {
            const arg = one(key, n => ts.isStringLiteral(n) && n.text === 'split-size-' + key);
            replace(arg, "'custom-split-size-" + key + "'");
            replace(arg.parent.arguments[1], String(size));
            if (key === 'ob') after(arg.parent.parent.parent.parent, "\nconst [sizeOc, setSizeOc] = useLocalStorage<number>('custom-split-size-oc', 25);");
        }
        const panel = tag('Subtitle').parent;
        const handle = one('字幕分隔条', n => ts.isJsxElement(n) && n.openingElement.tagName.getText() === 'ResizableHandle', panel.parent);
        after(panel, handle.getText() + '<ResizablePanel className="relative overflow-hidden" defaultSize={sizeOc} onResize={setSizeOc}><SideWebPane /></ResizablePanel>');
    });
    if (c.chatgptPanel && c.subtitleSend) edit(layout + 'MainSubtitle.tsx', ({tag, after, imports}) => {
        imports.push("import SendToGptButton from '@/custom/chatgpt/SendToGptButton';");
        after(tag('LearningModeButton'), '<SendToGptButton text={sentence?.text || sentence?.textZH || ""} className="opacity-80 hover:opacity-100 h-7 w-7 flex items-center justify-center rounded-md hover:bg-muted/60" />');
    });
    if (c.clickVideoToPlay) edit(layout + 'Stage.tsx', ({tag, replace}) => {
        const engine = tag('PlayerEngine');
        replace(engine, '<div className="w-full h-full absolute top-0 left-0 cursor-pointer" onClick={() => playerActions.togglePlay()}>' + engine.getText() + '</div>');
    });
    if (c.pauseOnMenuReturn) edit(player + 'hooks/usePlayerBridge.ts', ({imports, variable, call, replace, before}) => {
        imports.push("import { useReturningVideo } from '@/custom/player/menu';");
        const ready = variable('handlePlayerReady');
        before(ready.parent.parent, 'const returningVideo = useReturningVideo();\n');
        const seek = call('playerActions.seekTo', ready);
        const play = call('playerActions.play', ready);
        before(seek.parent, 'const autoPlay = returningVideo.current !== currentVideoId;\n');
        replace(seek.arguments[0], '{ ...' + seek.arguments[0].getText() + ', play: autoPlay }');
        replace(play.parent, 'if (autoPlay) playerActions.play(); returningVideo.current = undefined;');
    });
};
