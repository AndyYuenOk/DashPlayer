const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {upstream} = require('./init-upstream.cjs');
const custom = path.resolve(__dirname, '..');
const work = path.join(custom, '.work');
const outDir = path.join(work, 'out');
const packagedDir = path.join(outDir, 'DashPlayer-win32-x64');
const config = require('../config.json');

/** 在隔离目录导出干净的索引快照，复用同版本依赖与本地资源。 */
function prepare() {
    execFileSync('git', ['diff','--cached','--quiet'], {cwd:upstream});
    if (fs.existsSync(work)) {
        if (fs.lstatSync(work).isSymbolicLink() || !fs.existsSync(path.join(work,'.custom-work'))) throw Error('拒绝清理未识别的工作目录');
        const deps = path.join(work,'node_modules');
        if (fs.existsSync(deps) && fs.lstatSync(deps).isSymbolicLink()) fs.unlinkSync(deps);
        fs.rmSync(work,{recursive:true,force:true,maxRetries:3});
    }
    fs.mkdirSync(work);
    fs.writeFileSync(path.join(work,'.custom-work'),'');
    execFileSync('git',['checkout-index','--all','--prefix=' + work.replaceAll('\\','/') + '/'],{cwd:upstream});
    fs.symlinkSync(path.join(upstream,'node_modules'),path.join(work,'node_modules'),'junction');
    const changes = require('./ast.cjs')(work,config);
    for (const [file, code] of changes) {
        const dest = path.join(work,'.overrides',file);
        fs.mkdirSync(path.dirname(dest),{recursive:true});
        fs.writeFileSync(dest,code);
        console.log('已适配',file);
    }
    for (const dir of ['resources','lib']) fs.cpSync(path.join(upstream,dir),path.join(work,dir),{recursive:true});
    fs.cpSync(path.join(custom,'modules'),path.join(work,'src/custom'),{recursive:true,errorOnExist:true,force:false});
    fs.copyFileSync(path.join(custom,'config.json'),path.join(work,'src/config.json'));
    fs.copyFileSync(path.join(__dirname,'plugin.ts'),path.join(work,'custom-plugin.ts'));
    for (const target of ['main','renderer']) {
        const base = 'vite.' + target + '.config';
        const entry = path.join(work,base+'.ts');
        fs.renameSync(entry,path.join(work,base+'.upstream.ts'));
        fs.writeFileSync(entry, [
            "import original from './" + base + ".upstream';",
            "export * from './" + base + ".upstream';",
            "import {customPlugin} from './custom-plugin';",
            "if (typeof original === 'function') throw Error('上游构建配置已改为函数');",
            "export default {...original, plugins: [customPlugin(), ...(original.plugins ?? [])]};",
        ].join('\n'));
    }
    return [...changes.keys()];
}

/** 在指定版本的 Node 中打包，校验通过后由启动进程发布。 */
async function packageApp() {
    const files = prepare();
    process.chdir(work);
    const projectRequire = require('node:module').createRequire(path.join(work, 'package.json'));
    const {api} = projectRequire('@electron-forge/core');
    const [result] = await api.package({dir:work, platform:'win32', arch:'x64', outDir});
    for (const file of files) {
        if (!fs.existsSync(path.join(work, '.overrides', file + '.used'))) throw Error('构建未加载 ' + file);
    }
    if (result.packagedPath !== packagedDir) throw Error('产物路径异常');
    for (const file of [
        'dashplayer.exe', 'resources/app.asar', 'resources/lib/ffmpeg.exe', 'resources/lib/ffprobe.exe',
        'resources/resources/dictionary.v2.jsonl', 'resources/resources/mobile/index.html',
    ]) {
        if (!fs.statSync(path.join(packagedDir, file)).size) throw Error('文件为空 ' + file);
    }
}

if (require.main === module) packageApp().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
module.exports = {prepare,work,upstream,packagedDir};
