/** 接入主窗口、标题栏和设置生命周期，限定到主窗口构造参数。 */
module.exports = function windowAdapters(c, edit) {
    if (c.nativeTitleBar || c.chatgptPanel || c.youdaoDictionary) edit('src/main.ts', ({ts, variable, one, replace, before, after, imports}) => {
        const win = variable('mainWindow');
        const prop = name => one(name, n => ts.isPropertyAssignment(n) && n.name.getText() === name, win);
        if (c.chatgptPanel) before(prop('webPreferences').initializer.properties[0], 'webviewTag: true, ');
        if (c.nativeTitleBar) {
            const frame = one('原生边框', n => ts.isPropertyAssignment(n) && n.name.getText() === 'frame' && n.initializer.kind === ts.SyntaxKind.FalseKeyword, win);
            replace(frame, 'frame: true, autoHideMenuBar: true');
        }
        if (c.youdaoDictionary) {
            imports.push("import { configureDictionary } from './custom/window/dictionary';");
            after(win.parent.parent, '\nconfigureDictionary(mainWindow);');
        }
    });
    if (c.nativeTitleBar) {
        edit('src/fronted/components/layout/TitleBar/TitleBar.tsx', ({variable, one, ts, before}) => {
            const body = variable('TitleBar').initializer.body;
            variable('isWindows');
            before(one('标题栏返回', n => ts.isReturnStatement(n) && n.parent === body), 'if (isWindows) return null;\n');
        });
        edit('src/fronted/features/file-browser/HomePage.tsx', ({tag, replace}) => {
            const header = tag('header').parent;
            if (!header.getText().includes('<TitleBar')) throw Error('首页标题栏结构变化');
            replace(header, '');
        });
    }
    if (c.systemTheme) edit('src/fronted/app/bootstrap/initSettingsSync.ts', ({imports, call, before, after, one, ts}) => {
        imports.push("import { followSystemTheme } from '@/custom/theme/system';");
        const init = one('同步入口', n => ts.isFunctionDeclaration(n) && n.name?.text === 'initSettingsSync');
        before(init.body.statements[0], 'let stopTheme: (() => void) | undefined;\n');
        after(call('useSetting.getState().initialize').parent, '\nif (active) stopTheme = followSystemTheme();');
        after(init.body.statements[0], '\nlet active = true;');
        before(call('unsubscribe').parent, 'active = false; stopTheme?.();\n');
    });
};
