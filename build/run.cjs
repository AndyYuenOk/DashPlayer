const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {prepare,work,upstream} = require('./prepare.cjs');
require('./init-upstream.cjs').ensureUpstream();
const name = 'DashPlayer-win32-x64';
const target = path.join(path.resolve(__dirname, '..'),'out',name);
const update = process.argv.includes('--update');

/** 检查原仓库没有待提交内容，避免混入本地改动。 */
function clean() {
    const status = execFileSync('git',['status','--porcelain'],{cwd:upstream,encoding:'utf8'});
    if (status) throw Error('上游仓库有本地修改，已停止构建\n'+status);
}

/** 检查要替换的播放器是否正在使用，保留用户的播放会话。 */
function checkPlayer() {
    execFileSync('powershell.exe',['-NoProfile','-Command',
        'if (Get-Process dashplayer -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $env:DASH_TARGET }) { throw "Close DashPlayer before packaging." }'
    ],{env:{...process.env,DASH_TARGET:path.join(target,'dashplayer.exe')},stdio:'inherit'});
}

/** 只在新目录就绪后替换，重命名失败时恢复原位置。 */
function publish(dir) {
    checkPlayer();
    fs.mkdirSync(path.dirname(target),{recursive:true});
    const previous = path.join(work,'previous');
    if (fs.existsSync(target)) fs.renameSync(target,previous);
    try {
        fs.renameSync(dir,target);
    } catch(error) {
        if (fs.existsSync(previous)) fs.renameSync(previous,target);
        throw error;
    }
    console.log('免安装版已更新',target);
}

/** 读取官方指定版本，按版本缓存独立运行环境，避免更改系统安装。 */
function runtime() {
    const version = fs.readFileSync(path.join(upstream,'.nvmrc'),'utf8').trim();
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('上游运行环境版本格式已改变');
    const dir = path.join(__dirname,'../.runtime',version);
    const node = path.join(dir,'node_modules/node-win-x64/bin/node.exe');
    const corepack = path.join(dir,'node_modules/corepack/dist/corepack.js');
    if (!fs.existsSync(node) || !fs.existsSync(corepack)) {
        fs.mkdirSync(dir,{recursive:true});
        execFileSync('cmd.exe',['/d','/c','npm install --ignore-scripts --no-save --no-audit --no-fund node-win-x64@'+version+' corepack@0.34.6'],{cwd:dir,stdio:'inherit'});
    }
    if (execFileSync(node,['-p','process.versions.node'],{encoding:'utf8'}).trim() !== version) throw Error('运行环境版本不匹配');
    return {node,corepack};
}

/** 快进更新并准备官方资源，仅生成当前平台的免安装目录。 */
async function build() {
    if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('仅支持 Windows x64');
    clean();
    checkPlayer();
    const opts = {cwd:upstream,stdio:'inherit'};
    if (update && !process.argv.includes('--prepared')) {
        execFileSync('git',['pull','--ff-only'],opts);
        clean();
    }
    const {node,corepack} = runtime();
    process.env.PATH = path.dirname(node) + path.delimiter + process.env.PATH;
    if (process.execPath.toLowerCase() !== node.toLowerCase()) {
        execFileSync(node,[__filename,...process.argv.slice(2),'--prepared'],{stdio:'inherit'});
        return;
    }
    if (update) {
        for (const cmd of ['install --frozen-lockfile','run build:mobile','run download']) {
            execFileSync(node,[corepack,'yarn',...cmd.split(' ')],opts);
        }
        clean();
    }
    const files = prepare();
    process.chdir(work);
    const projectRequire = require('node:module').createRequire(path.join(work,'package.json'));
    const {api} = projectRequire('@electron-forge/core');
    const [result] = await api.package({dir:work,platform:'win32',arch:'x64',outDir:path.join(work,'out')});
    for (const file of files) {
        if (!fs.existsSync(path.join(work,'.overrides',file+'.used'))) throw Error('构建未加载 '+file);
    }
    const dir = path.join(work,'out',name);
    if (result.packagedPath !== dir) throw Error('产物路径异常');
    for (const file of ['dashplayer.exe','resources/app.asar','resources/lib/ffmpeg.exe','resources/lib/ffprobe.exe','resources/resources/dictionary.sqlite','resources/resources/mobile/index.html']) {
        if (!fs.statSync(path.join(dir,file)).size) throw Error('文件为空 '+file);
    }
    clean();
    publish(dir);
}
build().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
