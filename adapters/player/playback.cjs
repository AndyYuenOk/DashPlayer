module.exports = function adaptPlayback(c, edit) {
    edit('playerStore.ts', ({ts, one, call, before, imports}) => {
        imports.push("import { rememberPlaybackMode } from '@/custom/player/playbackModePreference';");
        const applyPreset = one('应用播放预设', n => ts.isPropertyAssignment(n)
            && n.name.getText() === 'applyTrainingPreset');
        before(call('clearLoopPassThrough', applyPreset).parent,
            'rememberPlaybackMode(preset.id);\n      ');

        const clearPreset = one('清除播放预设', n => ts.isPropertyAssignment(n)
            && n.name.getText() === 'clearTrainingPreset');
        const resetState = one('重置播放模式', n => ts.isCallExpression(n)
            && n.expression.getText() === 'set'
            && n.arguments[0]?.getText().includes("activePresetId: 'normal'"), clearPreset);
        before(resetState.parent, "rememberPlaybackMode('normal');\n      ");
    });
    edit('components/TrainingModeControl.tsx', ({imports, variable, before}) => {
        imports.push("import { findRememberedPreset } from '@/custom/player/playbackModePreference';");
        // 读取实时状态，防止多个控件同时挂载或严格模式重复运行 effect 时重复应用。
        before(variable('loopTimesActive').parent.parent, `useEffect(() => {
        const preset = findRememberedPreset(usePlayer.getState().activePresetId, presets);
        if (preset) playerActions.applyTrainingPreset(preset);
    }, [activePresetId, presets]);
    `);
    });
    if (c.pauseOnMenuReturn) edit('hooks/usePlayerBridge.ts', ({imports, variable, call, replace, before, after}) => {
        imports.push("import { useReturningVideo } from '@/custom/player/menu';");
        const ready = variable('handlePlayerReady');
        before(ready.parent.parent, 'const returningVideo = useReturningVideo();\n');
        const seek = call('playerActions.seekTo', ready);
        const play = call('playerActions.play', ready);
        const autoPlayDecl = 'const autoPlay = returningVideo.current !== currentVideoId;\n';
        before(seek.parent, autoPlayDecl);
        replace(seek.arguments[0], '{ ...' + seek.arguments[0].getText() + ', play: autoPlay }');
        replace(play.parent, 'if (autoPlay) playerActions.play(); returningVideo.current = undefined;');
    });
};
