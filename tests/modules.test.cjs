const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fetchYoudaoDictionary: lookup, playYoudaoAudio: play } = require('../modules/dictionary/youdaoDict.ts');
const { mergeContractions, correctedTokens } = require('../modules/player/contractions.ts');
const { findRememberedPreset, getRememberedPlaybackMode, rememberPlaybackMode } = require('../modules/player/playbackModePreference.ts');

const response = meaning => ({ ok: true, json: async () => ({ ec: { word: { trs: [{ tran: meaning }] } } }) });

test('普通请求共享，刷新优先，慢响应不能覆盖新缓存', async t => {
    const resolvers = [];
    const fetch = t.mock.method(globalThis, 'fetch', () => new Promise(resolve => resolvers.push(resolve)));
    const first = lookup('word');
    const second = lookup(' Word! ');
    const refresh = lookup('word', true);
    const latest = lookup('WORD');
    assert.equal(fetch.mock.callCount(), 2);
    resolvers[1](response('new'));
    assert.equal(await refresh, await latest);
    resolvers[0](response('old'));
    assert.equal(await first, await second);
    assert.equal((await lookup('word')).definitions[0].meaning, 'new');
    assert.equal(fetch.mock.callCount(), 2);
});

test('请求失败后可以重试，刷新失败保留上次成功的释义', async t => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 503 }));
    await assert.rejects(lookup('retry'), /503/);
    fetch.mock.mockImplementationOnce(async () => response('success'));
    const result = await lookup('retry');
    await assert.rejects(lookup('retry', true), /503/);
    assert.equal(await lookup('retry'), result);
    assert.equal(fetch.mock.callCount(), 3);
});

test('有道词条兼容两种释义和网络兜底，保留空例句字段', async t => {
    const trs = [{ pos: 'v.', tran: '跑' }, { tr: [{ l: { i: ['n. 跑步'] } }] }];
    const web_trans = { 'web-translation': [{ trans: [{ value: '网络释义' }] }] };
    const blng_sents_part = { 'sentence-pair': [{ sentence: 'Unused.' }] };
    t.mock.method(globalThis, 'fetch', async url => ({
        ok: true,
        json: async () => ({ ec: { word: { trs: url.endsWith('run') ? trs : [] } }, web_trans, blng_sents_part }),
    }));
    assert.deepEqual((await lookup('run')).definitions, [
        { partOfSpeech: 'v.', meaning: '跑', examples: [] },
        { partOfSpeech: 'n.', meaning: '跑步', examples: [] },
    ]);
    assert.deepEqual((await lookup('fallback')).definitions, [{ partOfSpeech: '网络', meaning: '网络释义', examples: [] }]);
});

test('只保留最近使用的 256 个词条', async t => {
    const fetch = t.mock.method(globalThis, 'fetch', async url => response(url));
    for (let i = 0; i < 256; i++) await lookup('test' + i);
    await lookup('test0');
    await lookup('test256');
    await lookup('test0');
    assert.equal(fetch.mock.callCount(), 257);
    await lookup('test1');
    assert.equal(fetch.mock.callCount(), 258);
});

test('切换发音、结束和失败时释放音频，过期回调不能中断新发音', async t => {
    const audios = [];
    globalThis.Audio = class {
        constructor(url) { this.url = url; audios.push(this); }
        pause() { this.paused = true; }
        removeAttribute(name) { assert.equal(name, 'src'); this.released = true; }
        load() { assert.ok(this.released); }
        async play() { if (this.url.includes('fail')) throw Error('blocked'); }
    };
    t.after(() => { delete globalThis.Audio; });
    await play('first', 'uk');
    const onEnd = audios[0].onended;
    await play('second');
    onEnd();
    assert.match(audios[0].url, /type=1/);
    assert.match(audios[1].url, /type=2/);
    assert.ok(audios[0].paused && audios[0].released && !audios[1].paused);
    audios[1].onended();
    await play('fail');
    assert.ok(audios.every(audio => audio.released && !audio.onerror && !audio.onended));
});

function merge(source, tokens) {
    let cursor = 0;
    const parts = tokens.map(text => {
        const start = source.indexOf(text, cursor);
        if (start >= 0) cursor = start + text.length;
        return Object.freeze({ text, start, length: text.length, kind: /\p{L}/u.test(text) ? 'word' : 'text' });
    });
    return mergeContractions(parts, source);
}

test('缩写保留精确的原文长度，显示和查词使用合并后的词', () => {
    for (const [source, tokens, expected] of [
        ["I 'm", ['I', "'m"], "I'm"], ["can't", ['can', "'", 't'], "can't"],
        ['we ’ re', ['we', '’', 're'], 'we’re'], ["don't", ['do', "n't"], "don't"],
        ["I'd've", ['I', "'d", "'ve"], "I'd've"], ['OʼBrien', ['O', 'Brien'], 'OʼBrien'],
    ]) {
        const result = merge(source, tokens);
        assert.equal(result.length, 1);
        assert.equal(result[0].length, source.length);
        assert.equal(result[0].text, expected);
        assert.equal(result[0].lemma, expected.toLowerCase());
    }
    const repeated = merge("he's he's", ['he', 's', 'he', 's']);
    assert.deepEqual(repeated.map(part => part.text), ["he's", "he's"]);
});

test('修正字幕保留空格、标点及单词的原始位置', () => {
    const text = "Hello,  we ’ re here!";
    const parts = correctedTokens(text);
    assert.equal(parts.map(p => p.text).join(''), text);
    const merged = mergeContractions(parts, text);
    assert.equal(merged.map(p => p.text).join(''), "Hello,  we’re here!");
    assert.equal(merged.find(p => p.text === 'here').start, text.indexOf('here'));
});

test('标点、引文和未定位词块不得意外合并', () => {
    for (const [source, tokens] of [
        ["Bill, 'yes'", ['Bill', "'", 'yes', "'"]], ["said 'hello'", ['said', "'", 'hello', "'"]],
        ["I said 's' once", ['I', 'said', "'", 's', "'", 'once']],
        ["spell 're'.", ['spell', "'re", "'", '.']], ['say ’t’', ['say', 't']],
        ['we are', ['we', "'", 'are']], ["we're", ['missing', "'", 're']], ["we're", ['we', "'", 'missing']],
    ]) assert.deepEqual(merge(source, tokens).map(part => part.text), tokens);
});

test('播放模式仅恢复有效的非默认预设，已选中时不覆盖，写入去重', t => {
    const presets = [{ id: 'normal' }, { id: 'slow' }];
    let saved = 'deleted';
    let writes = 0;
    globalThis.window = { localStorage: {
        getItem: () => saved,
        setItem(key, value) { assert.equal(key, 'dashplayer-last-playback-mode'); saved = value; writes++; },
    } };
    t.after(() => { delete globalThis.window; });
    assert.equal(findRememberedPreset('normal', presets), undefined);
    rememberPlaybackMode('slow');
    rememberPlaybackMode('slow');
    assert.equal(writes, 1);
    assert.equal(findRememberedPreset('normal', []), undefined);
    assert.equal(findRememberedPreset('normal', presets), presets[1]);
    assert.equal(findRememberedPreset('slow', presets), undefined);
    assert.equal(findRememberedPreset(null, presets), undefined);
    rememberPlaybackMode('normal');
    assert.equal(findRememberedPreset('normal', presets), undefined);
});

test('本地存储不可用或写满时不打断播放', t => {
    t.after(() => { delete globalThis.window; });
    globalThis.window = { get localStorage() { throw Error('denied'); } };
    assert.equal(getRememberedPlaybackMode(), null);
    rememberPlaybackMode('slow');
    globalThis.window = { localStorage: { getItem: () => null, setItem() { throw Error('full'); } } };
    rememberPlaybackMode('slow');
});

test('同一窗口会话只配置一次有道请求，不影响其他请求头', () => {
    const { configureDictionary } = require('../modules/window/dictionary.ts');
    const calls = [];
    const session = { webRequest: { onBeforeSendHeaders: (...args) => calls.push(args) } };
    configureDictionary({ webContents: { session } });
    configureDictionary({ webContents: { session } });
    assert.equal(calls.length, 1);
    const [[filter, handler]] = calls;
    assert.deepEqual(filter.urls, ['https://dict.youdao.com/*']);
    let headers;
    handler({ requestHeaders: { Origin: 'local', referer: 'local', Accept: 'application/json' } }, result => { headers = result.requestHeaders; });
    assert.deepEqual(headers, { Accept: 'application/json' });
});

test('主题保存串行执行，停止同步后不再写入', async t => {
    const ts = require('../Upstream/node_modules/typescript');
    const source = require('node:fs').readFileSync(require.resolve('../modules/theme/system.ts'), 'utf8');
    const js = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS });
    const media = new EventTarget();
    media.matches = true;
    const writes = [];
    const values = new Map([['appearance.theme', 'light']]);
    const settings = { values, setSetting(key, value) {
        return new Promise(resolve => writes.push({ value, save() { values.set(key, value); resolve(); } }));
    } };
    const theme = {};
    globalThis.window = { matchMedia: () => media };
    t.after(() => { delete globalThis.window; });
    new Function('exports', 'require', js)(theme, () => ({ __esModule: true, default: { getState: () => settings, error: assert.fail } }));
    const stop = theme.followSystemTheme();
    media.dispatchEvent(new Event('change'));
    media.matches = false;
    media.dispatchEvent(new Event('change'));
    assert.deepEqual(writes.map(write => write.value), ['dark']);
    writes[0].save();
    await Promise.resolve();
    assert.deepEqual(writes.map(write => write.value), ['dark', 'light']);
    stop();
    media.matches = true;
    media.dispatchEvent(new Event('change'));
    writes[1].save();
    await Promise.resolve();
    assert.equal(writes.length, 2);
});
