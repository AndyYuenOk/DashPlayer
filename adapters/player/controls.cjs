const player = '@/fronted/features/player/';
const components = player + 'components/';

/** 普通、全屏控制栏都停靠在视频下方，保留各自的进度条与按钮布局。 */
function dockControls(fullscreen) {
    return ({ts, one, tag, attribute, removeVariable, removeImport, importFrom, replace}) => {
        const variables = ['barVisible', 'maskAdjust', 'menuOpen', 'modeMenuOpen', 'audioMenuOpen', 'pinned'];
        if (fullscreen) variables.push('mouseOver');
        else variables.push('mouseOverOut', 'mouseOverTimeout', 'onMouseLeave', 'handleMouseMove', 'handleMouseMoveIn');
        for (const name of variables) removeVariable(name);
        removeImport(player + 'playerUiStore');
        removeImport(components + 'hardsubMaskBarLayout');
        removeImport(components + 'controlBarZone');
        removeImport(fullscreen ? './ControlBarPinButton' : components + 'subtitles/ControlBarPinButton');
        const react = importFrom('react');
        // 两个控制栏移除 hooks 后都退回默认导入，避免残留未使用的具名导入。
        replace(react, "import React from 'react';");
        replace(tag('ControlBarPinButton'), '');
        replace(attribute(tag('AudioEnhanceControl'), 'onOpenChange'), '');
        const modes = tag('PlaybackModeControls');
        if (fullscreen) {
            replace(attribute(modes, 'onMenuOpenChange'), '');
        } else {
            replace(modes, '');
            removeImport(components + 'PlaybackGlobalControls', 'PlaybackModeControls');
        }

        const wrapper = one('控制栏外层', n => ts.isJsxOpeningElement(n) && n.tagName.getText() === 'div'
            && n.getText().includes('maskAdjust.liftPx'));
        const panel = one('控制栏面板', n => ts.isJsxOpeningElement(n) && n.parent.parent === wrapper.parent
            && n.tagName.getText() === 'div' && n.getText().includes('maskAdjust.ghost'), wrapper.parent);
        for (const name of [fullscreen ? 'onMouseEnter' : 'onMouseMove', 'onMouseLeave', 'style']) {
            replace(attribute(wrapper, name), '');
        }
        if (!fullscreen) replace(attribute(panel, 'onMouseMove'), '');
        replace(attribute(wrapper, 'className').initializer, fullscreen
            ? '"w-full shrink-0 p-0 pointer-events-auto"'
            : "{cn('w-full shrink-0 text-white/90 pointer-events-auto', className)}");
        // 只替换自动隐藏逻辑，保留上游 playbackPanel 的容器查询、焦点样式和间距。
        const visibility = one('控制栏显隐', n => ts.isConditionalExpression(n)
            && n.condition.getText() === 'maskAdjust.ghost', attribute(panel, 'className'));
        replace(visibility, "'rounded-none opacity-100'");
    };
}

function panelButton({ts, one, tag, call, variable, attribute, addParameter, after, replace, imports}) {
    imports.push("import { CAPTION_CARD_BUTTON_CLASS, CAPTION_CARD_IDLE_CLASS, CAPTION_ICON_SLOT_CLASS } from './captionCardShell';");
    addParameter('ControlButton', '{ toolbar = false }: { toolbar?: boolean } = {}');
    // 页面按钮始终挂载，工具栏副本无需再次注册快捷键。
    const hotkey = call('useHotkeys');
    const enabled = one('面板快捷键开关', n => ts.isPropertyAssignment(n) && n.name.getText() === 'enabled', hotkey);
    after(enabled.initializer, ' && !toolbar');
    const hidden = one('面板按钮隐藏条件', n => ts.isIfStatement(n)
        && n.expression.getText() === 'fullScreen || learningVisible');
    // 学习页覆盖字幕栏，播客模式不挂载字幕栏，这时用页面上的悬浮按钮。
    after(variable('learningVisible').parent.parent, `
    const podcastMode = useLayout((s) => s.podcastMode);
    const floating = showSideBar || learningVisible || podcastMode;`);
    replace(hidden.expression, 'fullScreen || toolbar === floating');
    after(variable('isBrowsing').initializer, ' && !learningVisible');
    const style = attribute(tag('div'), 'className').initializer;
    replace(style, "{toolbar ? cn(CAPTION_ICON_SLOT_CLASS, 'relative select-none') : " + style.getText() + "}");
    // 定位按钮浮在工具栏上方，避免滚动浏览时挤走四宫格。
    after(tag('motion.div').tagName, ' className={toolbar ? "absolute bottom-full mb-2 z-20" : undefined}');
    const grid = tag('LayoutGrid');
    // 学习页保留四宫格，其他页面沿用上游的展开图标切换。
    for (const icon of [grid, tag('Maximize2')]) {
        const sidebar = one('图标切换条件', n => ts.isIdentifier(n) && n.text === 'showSideBar', attribute(icon, 'className'));
        replace(sidebar, '(showSideBar && !learningVisible)');
    }
    replace(attribute(grid, 'size').initializer, '{toolbar ? 14 : 18}');
    const buttonStyle = attribute(grid.parent.openingElement, 'className').initializer.expression;
    replace(buttonStyle, "toolbar ? cn(controlFocus, CAPTION_CARD_BUTTON_CLASS, CAPTION_CARD_IDLE_CLASS, 'grid place-items-center') : " + buttonStyle.getText());
}

module.exports = function adaptControls(c, edit) {
    edit('components/ControlButton.tsx', panelButton);
    edit('components/srt-layout/ControlBar.tsx', dockControls(false));
    edit('components/subtitles/OverlayControlBar.tsx', dockControls(true));
    edit('components/srt-layout/Stage.tsx', ({ts, tag, one, attribute, replace, after, imports}) => {
        const engine = tag('PlayerEngine');
        if (c.clickVideoToPlay) {
            replace(engine, '<div className="w-full h-full absolute top-0 left-0 cursor-pointer" onClick={() => playerActions.togglePlay()}>' + engine.getText() + '</div>');
        }
        imports.push(`import OverlayControlBar from '${components}subtitles/OverlayControlBar';`);
        const rootClasses = one('视频外层', n => ts.isStringLiteral(n)
            && n.text === 'w-full h-full relative bg-transparent transition-colors duration-300');
        replace(rootClasses, "'w-full h-full min-h-0 flex flex-col relative bg-transparent transition-colors duration-300'");
        const stage = engine.parent;
        replace(attribute(stage.openingElement, 'className').initializer,
            '"relative flex-1 min-h-0 w-full flex items-center justify-center"');
        const bar = tag('PlaybackControlBar', stage);
        const expression = one('视频控制栏', n => ts.isJsxExpression(n) && n.parent === stage
            && n.pos <= bar.pos && n.end >= bar.end, stage);
        const style = attribute(bar, 'className').initializer;
        const docked = expression.getText().slice(0, style.getStart() - expression.getStart()) + '"w-full"'
            + expression.getText().slice(style.end - expression.getStart());
        replace(expression, '');
        after(stage, '\n                ' + docked
            + '\n                {fullScreen && (<OverlayControlBar onTimeChange={(time) => playerActions.seekTo({ time })} className="w-full" />)}');
    });
    edit('components/subtitles/FullscreenSubtitleOverlay.tsx', ({tag, replace, removeImport}) => {
        replace(tag('OverlayControlBar'), '');
        removeImport('./OverlayControlBar');
        removeImport(components + 'PlayerActions');
    });
};
