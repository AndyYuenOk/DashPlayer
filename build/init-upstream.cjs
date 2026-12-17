const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const root = path.resolve(__dirname, '..');
const upstream = path.join(root, 'Upstream');
const {upstream: {repository,branch}} = require('../config.json');

function git(args, cwd) {
    execFileSync('git', args, {cwd,stdio:'inherit'});
}

function ensureUpstream() {
    if (!fs.existsSync(path.join(upstream,'.git'))) {
        if (fs.existsSync(upstream) && fs.readdirSync(upstream).length) {
            throw Error('Upstream exists but is not a Git repository. Move or remove it, then initialize again.');
        }
        fs.mkdirSync(root,{recursive:true});
        git(['clone','--branch',branch,'--single-branch',repository,upstream],root);
        return;
    }
    const remote = execFileSync('git',['remote','get-url','origin'],{cwd:upstream,encoding:'utf8'}).trim();
    if (remote.replace(/\.git$/,'') !== repository.replace(/\.git$/,'')) {
        throw Error(`Unexpected Upstream origin: ${remote}`);
    }
}

if (require.main === module) ensureUpstream();
module.exports = {ensureUpstream,upstream};
