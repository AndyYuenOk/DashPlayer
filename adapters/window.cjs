/** 接入主窗口、标题栏和设置生命周期，限定到主窗口构造参数。 */
module.exports = function windowAdapters(c, edit) {
    edit('src/main.ts', ({ts, variable, one, replace, before, after, imports}) => {
        const win = variable('mainWindow');
        imports.push("import { registerCloudAudio } from './custom/cloud/main';");
        after(win.parent.parent, '\nregisterCloudAudio(mainWindow);');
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
    edit('src/fronted/features/settings/ServiceResourceSetting.tsx', ({ts, one, after, imports}) => {
        imports.push("import CloudSettings from '@/custom/cloud/CloudSettings';");
        const study = one('视频学习模型', n => ts.isJsxAttribute(n) && n.name.getText() === 'value'
            && n.initializer?.getText() === '{sentenceLearningValue}');
        const row = ts.findAncestor(study, n => ts.isJsxElement(n) && n.openingElement.tagName.getText() === 'SettingRow');
        if (!row) throw Error('未找到视频学习设置行');
        after(row, '<CloudSettings models={availableModels} saving={credentialSaveStatus === "saving"} />');
    });
    if (c.nativeTitleBar) {
        // 7.1 的自绘标题栏在文件列表、控制区和视频预览上方分别预留了空间。
        edit('src/fronted/features/player/PlayerPage.tsx', ({ts, one, tag, attribute, replace}) => {
            for (const component of ['FileBrowser', 'ControlBox']) {
                replace(attribute(tag(component), 'reserveTitleBar').initializer, '{false}');
            }
            const margin = one('预览标题栏间距', n => ts.isBinaryExpression(n)
                && n.left.getText() === 'showPlayer' && n.right.text === 'mt-10');
            replace(margin, 'false');
        });
        edit('src/fronted/components/layout/TitleBar/TitleBar.tsx', ({variable, one, ts, before}) => {
            const body = variable('TitleBar').initializer.body;
            variable('isWindows');
            before(one('标题栏返回', n => ts.isReturnStatement(n) && n.parent === body), 'if (isWindows) return null;\n');
        });
        edit('src/fronted/features/file-browser/HomePage.tsx', ({tag, replace, removeImport}) => {
            const header = tag('header').parent;
            tag('TitleBar', header);
            removeImport('@/fronted/components/layout/TitleBar/TitleBar');
            replace(header, '');
        });
    }
    if (c.systemTheme) edit('src/fronted/app/bootstrap/initSettingsSync.ts', ({imports, call, before, after, one, ts, replace, variable}) => {
        imports.push("import { followSystemTheme } from '@/custom/theme/system';");
        const init = one('同步入口', n => ts.isFunctionDeclaration(n) && n.name?.text === 'initSettingsSync');
        const logger = variable('logger', init).parent.parent;
        before(logger, 'let active = true;\nlet stopTheme: (() => void) | undefined;\n');
        after(call('useSetting.getState().initialize', init).parent, '\nif (active) stopTheme = followSystemTheme();');
        const unsubscribe = call('unsubscribe', init);
        replace(unsubscribe.parent, 'active = false; stopTheme?.();\nunsubscribe();');
    });
};
