const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {ensureUpstream,syncUpstream,upstream} = require('./init-upstream.cjs');
const {work,packagedDir} = require('./prepare.cjs');
const target = path.join(__dirname,'../out',path.basename(packagedDir));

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
function publish() {
    checkPlayer();
    fs.mkdirSync(path.dirname(target),{recursive:true});
    const previous = path.join(work,'previous');
    if (fs.existsSync(target)) fs.renameSync(target,previous);
    try {
        fs.renameSync(packagedDir,target);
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

if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('仅支持 Windows x64');
ensureUpstream();
clean();
checkPlayer();

const update = process.argv.includes('--update');
const opts = {cwd:upstream,stdio:'inherit'};
syncUpstream(update);
clean();

// 更新后再读取 .nvmrc，直接用指定 Node 准备资源和打包。
const {node,corepack} = runtime();
process.env.PATH = path.dirname(node) + path.delimiter + process.env.PATH;
if (update) {
    for (const cmd of ['install --frozen-lockfile','run build:mobile','run download']) {
        execFileSync(node,[corepack,'yarn',...cmd.split(' ')],opts);
    }
    clean();
}
execFileSync(node,[require.resolve('./prepare.cjs')],{stdio:'inherit'});
clean();
publish();
