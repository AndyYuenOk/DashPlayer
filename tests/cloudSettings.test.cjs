const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const deps = require('node:module').createRequire(require.resolve('../Upstream/package.json'));
const ts = deps('typescript');
const { JSDOM } = deps('jsdom');

test('单句识别只显示已保存的云服务模型，选择即保存', async t => {
    const dom = new JSDOM('<body></body>', { url: 'https://localhost/' });
    global.window = dom.window;
    global.document = window.document;
    document.hasFocus = () => true;
    const { render, fireEvent, waitFor, cleanup } = deps('@testing-library/react');
    t.after(() => { cleanup(); dom.window.close(); delete global.window; delete global.document; });
    const react = deps('react');
    const calls = [];
    const mocks = {
        './client': { cloud: async (action, data) => {
            calls.push([action, data]);
            return { cloudModel: action === 'selectModel' ? data : 'other' };
        } },
        '@/fronted/features/settings/components/form': { SettingRow: ({ children }) => children },
        '@/fronted/components/ui/select': {
            Select: ({ children, disabled, value, onValueChange }) => react.createElement('select', {
                disabled, value, onChange: e => onValueChange(e.target.value),
            }, children),
            SelectContent: ({ children }) => children, SelectTrigger: () => null, SelectValue: () => null, SelectItem: 'option',
        },
    };
    const code = ts.transpile(fs.readFileSync(require.resolve('../modules/cloud/CloudSettings.tsx'), 'utf8'), {
        jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    });
    const ui = {};
    new Function('exports', 'require', code)(ui, name => mocks[name] || deps(name));
    const screen = render(react.createElement(ui.default, { models: ['speech', 'other'] }));
    const select = screen.getByRole('combobox');
    await waitFor(() => assert.equal(select.value, 'other'));
    assert.deepEqual(Array.from(select.options, o => o.value), ['speech', 'other']);
    assert.equal(screen.queryByText('自定义中转站'), null);
    assert.equal(screen.container.querySelector('input'), null);
    fireEvent.change(select, { target: { value: 'speech' } });
    await waitFor(() => assert.equal(select.value, 'speech'));
    assert.deepEqual(calls, [['settings', undefined], ['selectModel', 'speech']]);
    screen.rerender(react.createElement(ui.default, { models: [] }));
    assert.ok(select.disabled);
    assert.match(screen.getByRole('alert').textContent, /重新选择/);
});
