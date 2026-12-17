import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/** 在编译前提供已经过语法校验的源码，记录实际进入构建的文件。 */
export function customPlugin(): Plugin {
    const root = process.cwd();
    const dir = path.join(root, '.overrides');
    return {
        name: 'dashplayer-custom',
        enforce: 'pre',
        transform(_, id) {
            const file = path.relative(root, id);
            if (!file.startsWith('src' + path.sep)) return;
            const override = path.join(dir, file);
            if (!fs.existsSync(override)) return;
            fs.writeFileSync(override + '.used', '');
            return {code: fs.readFileSync(override, 'utf8'), map: null};
        },
    };
}
