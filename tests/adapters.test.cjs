const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const adapt = require('../build/ast.cjs');
const config = require('../config.json');
const root = path.resolve(__dirname, '../Upstream');
const ts = require(path.join(root, 'node_modules/typescript'));
const flags = Object.keys(config).filter(key => typeof config[key] === 'boolean');
const enabled = Object.fromEntries(flags.map(key => [key, true]));
const disabled = Object.fromEntries(flags.map(key => [key, false]));

for (const [label, options] of Object.entries({
    '当前配置': config,
    '关闭全部开关': disabled,
    '关闭侧栏': { ...enabled, chatgptPanel: false },
    '关闭有道': { ...enabled, youdaoDictionary: false },
    '关闭发送、双音标与自动发音': { ...enabled, subtitleSend: false, dualPhonetic: false, autoPronunciation: false },
    '仅启用侧栏': { ...disabled, chatgptPanel: true },
})) {
    test('内存适配 / ' + label, () => {
        const files = adapt(root, options);
        const code = [...files.values()].join('\n');
        const includes = (text, expected) => assert.equal(code.includes(text), expected, text);
        const panel = options.chatgptPanel;
        const dict = options.youdaoDictionary;
        includes('webviewTag: true', panel);
        includes('<SideWebPane />', panel);
        includes('custom-split-size-oc', panel);
        includes('setLayout([50, 20, 30])', panel);
        includes('<RestoreLayoutButton', panel);
        includes('<SendToGptButton', panel && options.subtitleSend);
        includes('configureDictionary(mainWindow)', dict);
        includes('useYoudaoCard(token.text)', dict);
        includes('import { useYoudaoCard }', dict);
        includes('<DualPhoneticBar', dict && options.dualPhonetic);
        includes('if (pop && hovered) void playYoudaoAudio(word)', dict && options.autoPronunciation);
        includes('playerActions.togglePlay()', options.clickVideoToPlay);
        includes('useReturningVideo()', options.pauseOnMenuReturn);
        includes('followSystemTheme()', options.systemTheme);
        includes('autoHideMenuBar: true', options.nativeTitleBar);
        includes('import TitleBar from', false);
        includes('CAPTION_CARD_ANCHOR_CLASS', false);
        includes('CAPTION_CARD_BUTTON_CLASS', true);
        includes('mergeContractions(', true);
        includes('findRememberedPreset(', true);
        includes('!learningVisible && !toolbar', true);
        includes('aria-expanded={showSideBar}', true);
        assert.equal((code.match(/reserveTitleBar=[{]false[}]/g) ?? []).length, options.nativeTitleBar ? 2 : 0);
        const subtitle = files.get('src/fronted/features/player/components/srt-layout/MainSubtitle.tsx');
        assert.match(subtitle, /CAPTION_CARD_CLASS, SUBTITLE_TOOL_CURSOR/);
        assert.match(subtitle, /@container\/bar[^\n]+SUBTITLE_TOOL_CURSOR/);
        if (panel && options.subtitleSend) {
            assert.match(subtitle, /<ControlButton toolbar \/>\s*<CloudButton[^>]+\/>\s*<SendToGptButton[^>]+\/>\s*<\/TooltipProvider>/);
        }
        includes('<PlaybackModeBar />', true);
        includes('registerCloudAudio(mainWindow)', true);
        includes('<CloudSettings models={availableModels}', true);
        includes('<CloudButton key={correctionKey(sentence)}', true);
        assert.equal((code.match(/sentence=[{]corrected [?][?] sentence[}]/g) ?? []).length, 2);
        includes('(corrected ?? sentence).struct', true);
        includes('<ControlBarPinButton', false);
        includes('setAudioMenuOpen', false);
        includes('@container/bar', true);
        for (const file of ['srt-layout/ControlBar.tsx', 'subtitles/OverlayControlBar.tsx']) {
            const bar = files.get('src/fronted/features/player/components/' + file);
            assert.match(bar, /cn\(\s*playbackPanel,/);
            assert.doesNotMatch(bar, /maskAdjust|barVisible|setMouseOver|setModeMenuOpen/);
            assert.match(bar, /usePlaybackProgress\(/);
        }
        assert.equal((code.match(/<OverlayControlBar\b/g) ?? []).length, 1);
        if (dict) {
            const word = files.get('src/fronted/features/player/components/translatable-line/word.tsx');
            assert.doesNotMatch(word, /useDictionaryStream|createDictionaryRequestId|playerApi\.translateWord/);
            assert.match(word, /videoLearningApi\.favoriteWord/);
            if (options.dualPhonetic) {
                const card = files.get('src/fronted/features/player/components/translatable-line/openai-word-pop.tsx');
                assert.match(card, /<\/header>\s*<DualPhoneticBar\b/);
                assert.doesNotMatch(card, /title=\{headword\}[^>]*truncate/);
            }
        }
    });
}

test('四宫格在学习页和播客模式悬浮，在普通播放时进入工具栏，全屏时隐藏', () => {
    const source = adapt(root, config).get('src/fronted/features/player/components/ControlButton.tsx');
    const { outputText } = ts.transpileModule(source, { compilerOptions: {
        module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
    }});
    const state = { values: new Map() };
    const select = fn => fn(state);
    const icons = [];
    const jsx = (type, props) => {
        if (type === 'LayoutGrid' && !props.className.includes('opacity-0')) icons.push(props.size);
        return null;
    };
    const mocks = {
        __esModule: true, default: select, useSubtitleScrollState: select, useReducedMotion: () => false,
        useTranslation: () => ({ t: key => key }), useHotkeys: () => {}, motion: { div: 'div' },
        cn: (...args) => args.filter(Boolean).join(' '), LayoutGrid: 'LayoutGrid', jsx, jsxs: jsx,
    };
    const component = {};
    require('node:vm').runInNewContext(outputText, { exports: component, require: () => mocks });
    for (let mask = 0; mask < 16; mask++) {
        const [fullScreen, learningVisible, showSideBar, podcastMode] = [1, 2, 4, 8].map(bit => !!(mask & bit));
        Object.assign(state, { fullScreen, learningVisible, showSideBar, podcastMode });
        icons.length = 0;
        component.default({ toolbar: false });
        component.default({ toolbar: true });
        const hidden = fullScreen || (showSideBar && !learningVisible);
        assert.deepEqual(icons, hidden ? [] : [learningVisible || podcastMode ? 18 : 14], JSON.stringify(state));
    }
});

test('音标悬停按英美口音发音，点击可重播，未标注口音时默认美音', () => {
    const source = require('node:fs').readFileSync(path.resolve(__dirname, '../modules/dictionary/DualPhoneticBar.tsx'), 'utf8');
    const { outputText } = ts.transpileModule(source, { compilerOptions: {
        module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022,
    }});
    const calls = [];
    const component = {};
    const dependencies = {
        'react/jsx-runtime': require(path.join(root, 'node_modules/react/jsx-runtime')),
        'lucide-react': { Volume2: 'svg' },
        '@/fronted/lib/phonetic': { formatPhonetic: value => value },
        './youdaoDict': { playYoudaoAudio: (...args) => calls.push(args) },
    };
    require('node:vm').runInNewContext(outputText, { exports: component, require: name => dependencies[name] });
    const render = phonetic => component.default({ word: 'stop', phonetic });
    const buttons = phonetic => render(phonetic).props.children.filter(Boolean);
    const [uk, us] = buttons('英 /stɒp/  美 /stɑːp/');
    assert.equal(calls.length, 0);
    uk.props.onMouseEnter();
    us.props.onMouseEnter();
    let stopped = false;
    uk.props.onClick({ stopPropagation: () => { stopped = true; } });
    assert.ok(stopped);
    buttons('/stɑːp/')[0].props.onMouseEnter();
    assert.deepEqual(calls, ['uk', 'us', 'uk', 'us'].map(accent => ['stop', accent]));
    assert.equal(render(''), null);
});

test('节点缺失、歧义、重叠和无效语法均在构建前报错', () => {
    const transform = apply => adapt.transform(ts, 'sample.ts', 'const a = foo(1); foo(2);', apply);
    assert.throws(() => transform(({variable}) => variable('b')), /b 匹配数 0/);
    assert.throws(() => transform(({call}) => call('foo')), /foo 匹配数 2/);
    assert.throws(() => transform(({replace, variable}) => {
        const a = variable('a');
        replace(a, 'b = 1');
        replace(a.initializer, '2');
    }), /重叠/);
    assert.throws(() => transform(({replace, variable}) => replace(variable('a').initializer, '(')), /第 1 行/);
    assert.equal(transform(({replace, variable, call}) => {
        replace(call('foo', variable('a')), '3');
    }), 'const a = 3; foo(2);');
});
