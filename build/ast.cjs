const fs = require('node:fs');
const path = require('node:path');

/** 从上游依赖加载编译器，逐个文件收集位置互不重叠的修改。 */
module.exports = function adapt(root, config) {
    const ts = require(path.join(root, 'node_modules/typescript'));
    const output = new Map();

    /** 对指定源码执行结构匹配，节点缺失、歧义或生成语法错误都中止构建。 */
    function edit(file, apply) {
        const source = fs.readFileSync(path.join(root, file), 'utf8');
        const parse = text => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
        const tree = parse(source);
        const nodes = [];
        const edits = [];
        /** 按源码顺序收集子节点，保留父节点供局部定位。 */
        function collect(node) {
            nodes.push(node);
            ts.forEachChild(node, collect);
        }
        collect(tree);
        /** 限定搜索区域，要求命中唯一节点。 */
        function one(label, test, scope = tree) {
            const found = nodes.filter(n => n.pos >= scope.pos && n.end <= scope.end && test(n));
            if (found.length !== 1) throw Error(file + ' / ' + label + ' 匹配数 ' + found.length);
            return found[0];
        }
        const variable = name => one(name, n => ts.isVariableDeclaration(n) && n.name.getText() === name);
        const call = (name, scope) => one(name, n => ts.isCallExpression(n) && n.expression.getText() === name, scope);
        const tag = name => one(name, n => (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) && n.tagName.getText() === name);
        const replace = (n, text) => edits.push([n.getStart(), n.end, text]);
        const after = (n, text) => edits.push([n.end, n.end, text]);
        const before = (n, text) => edits.push([n.getStart(), n.getStart(), text]);
        const imports = [];
        apply({ts, one, variable, call, tag, replace, after, before, imports});
        let code = source;
        let limit = source.length;
        for (const [start, end, value] of edits.sort((a,b) => b[0] - a[0])) {
            if (end > limit) throw Error(file + ' 存在重叠修改');
            code = code.slice(0, start) + value + code.slice(end);
            limit = start;
        }
        code = imports.join('\n') + '\n' + code;
        const [error] = parse(code).parseDiagnostics;
        if (error) throw Error(file + ' ' + error.messageText);
        output.set(file, code);
    }
    require('../adapters/window.cjs')(config, edit);
    require('../adapters/player.cjs')(config, edit);
    require('../adapters/dictionary.cjs')(config, edit);
    return output;
};
