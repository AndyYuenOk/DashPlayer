const fs = require('node:fs');
const path = require('node:path');

/** 一次遍历建立按语法种类划分的索引，所有修改都以原始文件位置为准。 */
function transform(ts, file, source, apply) {
    function parse(text) {
        const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
        const [error] = tree.parseDiagnostics;
        if (error) {
            const { line, character } = tree.getLineAndCharacterOfPosition(error.start);
            throw Error(`第 ${line + 1} 行第 ${character + 1} 列 ${ts.flattenDiagnosticMessageText(error.messageText, '\n')}`);
        }
        return tree;
    }
    const tree = parse(source);
    const nodes = [];
    const byKind = new Map();
    const edits = [];
    const imports = [];
    function collect(node) {
        nodes.push(node);
        if (!byKind.has(node.kind)) byKind.set(node.kind, []);
        byKind.get(node.kind).push(node);
        ts.forEachChild(node, collect);
    }
    collect(tree);

    function one(label, test, scope = tree, kind) {
        const pool = kind === undefined ? nodes : byKind.get(kind) ?? [];
        const found = pool.filter(n => n.pos >= scope.pos && n.end <= scope.end && test(n));
        if (found.length !== 1) throw Error(`${label} 匹配数 ${found.length}，预期 1`);
        return found[0];
    }
    const variable = (name, scope) => one(name, n => n.name.getText() === name ||
        (ts.isArrayBindingPattern(n.name) && n.name.elements[0]?.name?.getText() === name), scope, ts.SyntaxKind.VariableDeclaration);
    const call = (name, scope) => one(name, n => n.expression.getText() === name, scope, ts.SyntaxKind.CallExpression);
    const tag = (name, scope) => one(name, n => (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && n.tagName.getText() === name, scope);
    const attribute = (element, name) => one(element.tagName.getText() + ' / ' + name,
        n => n.parent.parent === element && n.name.getText() === name, element, ts.SyntaxKind.JsxAttribute);
    const importFrom = name => one(name, n => n.moduleSpecifier.text === name, tree, ts.SyntaxKind.ImportDeclaration);
    const replace = (node, text) => edits.push([node.getStart(), node.end, text]);
    const replaceRange = (start, end, text) => edits.push([start, end, text]);
    const after = (node, text) => edits.push([node.end, node.end, text]);
    const before = (node, text) => edits.push([node.getStart(), node.getStart(), text]);
    function removeImport(module, member) {
        const declaration = importFrom(module);
        if (!member) return replace(declaration, '');
        const item = one(member, n => n.name.text === member, declaration, ts.SyntaxKind.ImportSpecifier);
        const remaining = item.parent.elements.filter(n => n !== item).map(n => n.getText());
        replace(item.parent, '{ ' + remaining.join(', ') + ' }');
    }
    function removeVariable(name, scope) {
        const list = variable(name, scope).parent;
        if (!ts.isVariableStatement(list.parent) || list.declarations.length !== 1) throw Error(name + ' 不是独立声明');
        replace(list.parent, '');
    }
    function addParameter(name, text) {
        const fn = one(name, n => n.name?.text === name, tree, ts.SyntaxKind.FunctionDeclaration);
        if (fn.parameters.length) throw Error(name + ' 参数已变化');
        after(fn.getChildren().find(n => n.kind === ts.SyntaxKind.OpenParenToken), text);
    }
    apply({ts, one, variable, call, tag, attribute, importFrom, removeImport, removeVariable, addParameter, replace, replaceRange, after, before, imports});

    const chunks = imports.length ? [[...new Set(imports)].join('\n'), '\n'] : [];
    let cursor = 0;
    for (const [start, end, value] of edits.sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
        if (start < cursor) throw Error('存在重叠修改，位置 ' + start);
        chunks.push(source.slice(cursor, start), value);
        cursor = end;
    }
    chunks.push(source.slice(cursor));
    const code = chunks.join('');
    parse(code);
    return code;
}

module.exports = function adapt(root, config) {
    const ts = require(path.join(root, 'node_modules/typescript'));
    const output = new Map();
    function edit(file, apply) {
        try {
            if (output.has(file)) throw Error('适配器重复注册');
            const source = fs.readFileSync(path.join(root, file), 'utf8');
            output.set(file, transform(ts, file, source, apply));
        } catch (error) {
            throw Error(file + ' / ' + error.message, { cause: error });
        }
    }
    require('../adapters/window.cjs')(config, edit);
    require('../adapters/player.cjs')(config, edit);
    require('../adapters/dictionary.cjs')(config, edit);
    return output;
};
module.exports.transform = transform;
