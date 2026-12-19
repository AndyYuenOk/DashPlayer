// Run with Electron. Only generated audio and a disposable key go to the loopback server.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const ts = require('../Upstream/node_modules/typescript');
const temp = fs.mkdtempSync(path.join(app.getPath('temp'), 'dash-audio-test-'));
app.setPath('userData', temp);
const ffmpeg = path.resolve(__dirname, '../Upstream/lib/ffmpeg.exe');
function load(file, dependencies = {}) {
    const source = fs.readFileSync(path.resolve(__dirname, '../modules/cloud', file + '.ts'), 'utf8');
    const js = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true });
    const out = {};
    new Function('exports', 'require', js)(out, name => dependencies[name] || require(name));
    return out;
}
async function run() {
    const relay = load('relay');
    assert.equal(relay.responsesUrl('https://relay.example/v1/'), 'https://relay.example/v1/responses');
    assert.throws(() => relay.responsesUrl('http://relay.example/v1'));
    assert.throws(() => relay.clipRange({ start: 10, end: 9 }));
    assert.throws(() => relay.clipRange({ start: 0, end: 61 }));
    assert.equal(relay.responsesUrl('https://relay.example'), 'https://relay.example/v1/responses');
    assert.throws(() => relay.responsesUrl('https://relay.example/v1/chat/completions'));
    assert.throws(() => relay.responsesUrl('https://relay.example/v1/audio/transcriptions'));
    const lines = Array.from({ length: 9 }, (_, i) => ({ index: i * 2, fileHash: 'a', text: 'line' + i }));
    const context = relay.subtitleContext(lines, { ...lines[4] });
    assert.deepEqual(context, { before: ['line1', 'line2', 'line3'], after: ['line5', 'line6', 'line7'] });
    assert.deepEqual(relay.subtitleContext(lines, lines[0]).before, []);
    assert.deepEqual(relay.subtitleContext(lines, lines[8]).after, []);
    assert.deepEqual(relay.subtitleContext(lines, { ...lines[4], fileHash: 'b' }), { before: [], after: [] });
    assert.deepEqual(relay.clipRange({ start: 0.25, end: 1.5 }), { seek: 0, seconds: 2.5, targetSeconds: { start: 0.25, end: 1.5 } });
    const audio = path.join(temp, 'source.wav');
    require('node:child_process').execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', audio], { windowsHide: true });
    const requests = [];
    const server = http.createServer(async (req, res) => {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        requests.push({ url: req.url, auth: req.headers.authorization, body: Buffer.concat(chunks).toString('utf8') });
        if (requests.length > 1) { res.writeHead(400, { 'x-request-id': 'req_12345678' });
            res.end(JSON.stringify({ error: { message: 'Upstream request failed: ' + req.headers.authorization } })); return; }
        res.end(JSON.stringify({ status: 'completed', output: [
            { type: 'reasoning' },
            { type: 'message', content: [{ type: 'output_text', text: ' Test sentence. ' }] },
        ] }));
    });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const endpoint = 'http://127.0.0.1:' + server.address().port + '/v1';
    const preload = path.join(temp, 'preload.cjs');
    fs.writeFileSync(preload, "const { contextBridge, ipcRenderer } = require('electron'); contextBridge.exposeInMainWorld('electron', {call: (name, data) => ipcRenderer.invoke(name, data)});");
    const win = new BrowserWindow({ show: false, webPreferences: { preload } });
    try {
        const service = {
            'models.openai.available': 'first, second\nthird', 'apiKeys.openAi.apiFormat': 'openai',
            'apiKeys.openAi.endpoint': endpoint, 'apiKeys.openAi.key': 'shared-key',
        };
        load('main', { './relay': relay, '@/backend/infrastructure/settings/store': { storeGet: name => service[name] }, '@/backend/utils/runtimeEnv': { getRuntimeResourcePath: () => ffmpeg } }).registerCloudAudio(win);
        await win.loadURL('data:text/html,<p>Audio test</p>');
        const call = (action, data) => win.webContents.executeJavaScript('window.electron.call(' + JSON.stringify(relay.channel) + ',' + JSON.stringify({ action, data }) + ')');
        const clip = { path: audio, start: 1.25, end: 2.25, subtitle: "Original line", ...context };
        assert.ok((await call('recognize', clip)).error);
        const model = 'first';
        fs.writeFileSync(path.join(temp, 'sentence-relay.json'), JSON.stringify({ cloudModel: model }));
        assert.deepEqual((await call('settings')).value, { cloudModel: '' });
        assert.match((await call('recognize', clip)).error, /选择云服务模型/);
        assert.deepEqual((await call('selectModel', model)).value, { cloudModel: model });
        assert.deepEqual((await call('settings')).value, { cloudModel: model });
        assert.equal(requests.length, 0);
        const result = await call('recognize', clip);
        assert.equal(result.value, 'Test sentence.', result.error);
        assert.equal(requests.length, 1);
        const { url, auth, body } = requests[0];
        assert.equal(url, '/v1/responses');
        assert.equal(auth, 'Bearer shared-key');
        const payload = JSON.parse(body);
        assert.equal(payload.model, model);
        assert.ok(!body.includes('source.wav'));
        assert.equal(payload.messages, undefined);
        assert.equal(payload.store, false);
        const [hint, sound] = payload.input[0].content;
        assert.equal(hint.type, 'input_text');
        assert.deepEqual(JSON.parse(hint.text), { ...context, possiblyIncorrectSubtitle: clip.subtitle, targetSeconds: { start: 1, end: 2 } });
        assert.match(payload.instructions, /exclude adjacent dialogue/);
        assert.match(payload.instructions, /[inaudible]/);
        assert.equal(sound.type, 'input_audio');
        assert.equal(sound.input_audio, undefined);
        const prefix = 'data:audio/wav;base64,';
        assert.ok(sound.audio_url.startsWith(prefix));
        const wav = Buffer.from(sound.audio_url.slice(prefix.length), 'base64');
        assert.equal(wav.readUInt32LE(4), wav.length - 8);
        const offset = wav.indexOf('data');
        assert.equal(wav.readUInt32LE(offset + 4), wav.length - offset - 8);
        assert.equal(wav.subarray(0, 4).toString(), 'RIFF');
        assert.ok(wav.length > 96000 && wav.length < 97000, wav.length);
        const disk = path.join(temp, 'disk.wav');
        require('node:child_process').execFileSync(ffmpeg, ['-v', 'error', '-ss', '0.25', '-i', audio, '-t', '3',
            '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', disk], { windowsHide: true });
        assert.ok(wav.equals(fs.readFileSync(disk)), 'pipe and file WAV must match');
        const failure = await call('recognize', { ...clip, start: 3, end: 4 });
        const tail = Buffer.from(JSON.parse(requests[1].body).input[0].content[1].audio_url.slice(prefix.length), 'base64');
        assert.equal(tail.readUInt32LE(tail.indexOf('data') + 4), 64000);
        assert.match(failure.error, /HTTP 400.*上游请求失败.*req_12345678/);
        assert.ok(!failure.error.includes('shared-key'));
        assert.deepEqual(requests.map(r => r.url), ['/v1/responses', '/v1/responses']);
        assert.ok((await call('selectModel', 'unknown')).error);
        service['apiKeys.openAi.apiFormat'] = 'gemini';
        assert.ok((await call('selectModel', 'second')).error);
        service['apiKeys.openAi.apiFormat'] = 'openai';
        assert.equal((await call('selectModel', 'second')).value.cloudModel, 'second');
        assert.equal((await call('settings')).value.cloudModel, 'second');
        assert.deepEqual(JSON.parse(fs.readFileSync(path.join(temp, 'sentence-model.json'), 'utf8')), { cloudModel: 'second' });
        service['apiKeys.openAi.key'] = 'rotated-key';
        service['apiKeys.openAi.endpoint'] = endpoint.replace('/v1', '/shared/v1');
        assert.equal(requests.length, 2);
        await call('recognize', clip);
        assert.equal(requests[2].url, '/shared/v1/responses');
        assert.equal(requests[2].auth, 'Bearer rotated-key');
        assert.equal(JSON.parse(requests[2].body).model, 'second');
        service['models.openai.available'] = 'first';
        assert.match((await call('recognize', clip)).error, /重新选择/);
        assert.equal(requests.length, 3);
        assert.ok((await call('selectModel', '')).error);
        assert.equal((await call('settings')).value.cloudModel, 'second');
        assert.equal(requests.length, 3);
        console.log('PASS: shared models only, legacy settings ignored, no fallback, WAV, context, transcript');
    } finally { server.close(); win.destroy(); }
}
app.whenReady().then(run).then(() => app.exit(0), e => { console.error(e); app.exit(1); });
