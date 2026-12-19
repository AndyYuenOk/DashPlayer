// Run with Electron against local pages only: electron tests/sideWebBridge.cjs
const { app, BrowserWindow, session } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('../Upstream/node_modules/typescript');

const source = fs.readFileSync(require.resolve('../modules/chatgpt/sideWebBridge.ts'), 'utf8');
const bridge = {};
const js = ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS });
new Function('exports', 'require', js)(bridge, () => ({ smartSentence: true }));

async function run() {
    const isolated = session.fromPartition('test-subtitles');
    let html;
    // 所有 HTTPS 请求均由内存页面响应，真实站点不会收到测试字幕。
    isolated.protocol.handle('https', () => new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
    const win = new BrowserWindow({ show: false, webPreferences: { session: isolated, backgroundThrottling: false } });
    const page = win.webContents;
    bridge.registerSideWebview(page);
    const first = "When he doesn't get cucumbers,";
    const last = "he freaks and he eats people instead.";
    const sentence = first + ' ' + last;
    const rich = '<div contenteditable="true" id="prompt-textarea"><p><br></p></div>';
    const plain = '<textarea id="mobile-composer-prompt"></textarea>';
    async function load(editor, delay = 0, url = 'https://chatgpt.com/c/test') {
        html = `<button data-testid="send-button" onclick="wrong++">Other form</button>
            <form>
                <textarea name="prompt-textarea" hidden></textarea>
                ${editor}
                <button type="submit" hidden>Hidden</button>
                <button type="submit" aria-label="Send message" disabled>Send</button>
            </form>
            <script>
                const field = document.querySelector('[id]');
                const draft = () => field.isContentEditable ? field.innerText : field.value;
                const sent = [];
                let wrong = 0;
                field.oninput = () => setTimeout(() => document.querySelector('[aria-label]').disabled = false, 100);
                document.querySelector('form').onsubmit = event => {
                    event.preventDefault();
                    sent.push(draft());
                    if (${delay} >= 0) setTimeout(() => {
                        if (field.isContentEditable) field.innerHTML = '<p><br></p>';
                        else field.value = '';
                    }, ${delay});
                };
            </script>`;
        await win.loadURL(url);
    }
    async function send(text) {
        const result = await bridge.sendTextToChatGpt(text);
        assert.equal(result.ok, true, result.reason);
    }
    const submissions = () => page.executeJavaScript('[wrong, ...sent]');
    await load(rich);
    await send(sentence);
    assert.deepEqual(await submissions(), [0, sentence]);
    await load(rich);
    await send(first);
    assert.deepEqual(await submissions(), [0]);
    await send(last);
    assert.deepEqual(await submissions(), [0, sentence]);
    await load(plain, 1200);
    await send('Draft');
    await send(sentence);
    assert.deepEqual(await submissions(), [0, 'Draft ' + sentence]);
    await load(plain, -1);
    assert.equal((await bridge.sendTextToChatGpt(sentence)).ok, false);
    assert.deepEqual(await submissions(), [0, sentence]);
    assert.equal(await page.executeJavaScript('draft()'), sentence);

    await load(plain, 400);
    const pending = send(sentence);
    assert.equal((await bridge.sendTextToChatGpt(sentence)).reason, 'busy');
    await pending;
    assert.deepEqual(await submissions(), [0, sentence]);

    await load(plain);
    await page.executeJavaScript(`field.oninput = () => { field.value = 'edited'; }; void 0`);
    assert.equal((await bridge.sendTextToChatGpt(sentence)).ok, false);
    assert.deepEqual(await submissions(), [0]);
    assert.equal(await page.executeJavaScript('draft()'), 'edited');

    await load(plain);
    await page.executeJavaScript(`field.addEventListener('input', () => history.pushState({}, '', '/c/other'))`);
    assert.equal((await bridge.sendTextToChatGpt(sentence)).reason, 'page-changed');
    assert.deepEqual(await submissions(), [0]);

    // 提交后重建编辑器，只有留在当前对话时才可使用新草稿确认发送。
    for (const navigate of [false, true]) {
        await load(plain, -1);
        await page.executeJavaScript(`field.form.addEventListener('submit', () => {
            if (${navigate}) history.pushState({}, '', '/c/other');
            const replacement = field.cloneNode();
            replacement.value = '';
            field.replaceWith(replacement);
        })`);
        const result = await bridge.sendTextToChatGpt(sentence);
        assert.equal(result.ok, !navigate);
        if (navigate) assert.equal(result.reason, 'page-changed');
        assert.deepEqual(await submissions(), [0, sentence]);
    }

    await load(plain);
    await send('Next.');
    assert.deepEqual(await submissions(), [0, 'Next.']);

    await load(plain, 0, 'https://chatgpt.com.example.invalid/');
    assert.equal((await bridge.sendTextToChatGpt(sentence)).ok, false);
    assert.equal(await page.executeJavaScript('draft()'), '');
    // 地址检查后、脚本执行前发生导航的情况。
    bridge.registerSideWebview({ getURL: () => 'https://chatgpt.com/', executeJavaScript: code => page.executeJavaScript(code) });
    assert.equal((await bridge.sendTextToChatGpt(sentence)).reason, 'page-changed');
    assert.equal(await page.executeJavaScript('draft()'), '');
    for (const url of ['http://chatgpt.com/', 'https://chatgpt.com:8443/', 'https://chatgpt.com@example.invalid/', 'blob:https://chatgpt.com/test']) {
        let called = false;
        bridge.registerSideWebview({ getURL: () => url, executeJavaScript: () => { called = true; } });
        assert.equal((await bridge.sendTextToChatGpt(sentence)).ok, false);
        assert.equal(called, false);
    }
    bridge.registerSideWebview(null);
    assert.equal((await bridge.sendTextToChatGpt(sentence)).reason, 'webview-not-ready');
    assert.equal((await bridge.sendTextToChatGpt('  ')).reason, 'empty');
    assert.equal(bridge.parseWebUrl('chatgpt.com').href, 'https://chatgpt.com/');
    assert.equal(bridge.parseWebUrl('http://localhost:3000').href, 'http://localhost:3000/');
    assert.equal(bridge.parseWebUrl('javascript:alert(1)'), null);
    for (const part of ['Dr.', 'Wait...', 'Mr.”', 'Hmm…', 'Hello,']) assert.equal(bridge.shouldSubmitSubtitle(part), false);
    for (const part of ['“Yes.”', '好！', 'Ready?', '结束。']) assert.equal(bridge.shouldSubmitSubtitle(part), true);
    console.log('PASS: complete, split, slow, unconfirmed, double click, edited draft, navigation, origin, punctuation');
}

app.whenReady().then(run).then(() => app.exit(0), error => {
    console.error(error);
    app.exit(1);
});
