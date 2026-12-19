import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/** 在编译前提供已经过语法校验的源码，记录实际进入构建的文件。 */
export function customPlugin(): Plugin {
    const root = process.cwd();
    const dir = path.join(root, '.overrides');
    // 适配结果在编译前已固定，避免为每个非定制模块访问一次磁盘。
    const overrides = new Set(fs.readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter(file => /\.tsx?$/.test(file))
        .map(file => path.normalize(file)));
    return {
        name: 'dashplayer-custom',
        enforce: 'pre',
        transform(_, id) {
            const file = path.relative(root, id);
            if (!overrides.has(file)) return;
            const override = path.join(dir, file);
            const code = fs.readFileSync(override, 'utf8');
            fs.writeFileSync(override + '.used', '');
            return {code, map: null};
        },
    };
}
