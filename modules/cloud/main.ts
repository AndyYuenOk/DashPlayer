import { app, type BrowserWindow } from 'electron';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs';
import { storeGet } from '@/backend/infrastructure/settings/store';
import { getRuntimeResourcePath } from '@/backend/utils/runtimeEnv';
import { channel, clipRange, responsesUrl, upload, type Actions, type Clip } from './relay';

async function extract(clip: Clip) {
    const { seek, seconds } = clipRange(clip);
    if (!path.isAbsolute(clip.path) || !fs.statSync(clip.path, { throwIfNoEntry: false })?.isFile()) {
        throw Error('请先打开本地音视频文件');
    }
    try {
        const { stdout } = await promisify(execFile)(getRuntimeResourcePath('lib', 'ffmpeg.exe'), [
            '-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe', '-ss', String(seek), '-i', clip.path,
            '-t', String(seconds), '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-f', 'wav', 'pipe:1',
        ], { windowsHide: true, timeout: 30000, maxBuffer: 2100000, encoding: 'buffer' });
        // 管道输出无法回填 WAV 长度，上传前补齐 RIFF 和 data 的实际字节数。
        if (stdout.length < 100 || stdout.toString('ascii', 0, 4) !== 'RIFF') throw Error();
        stdout.writeUInt32LE(stdout.length - 8, 4);
        let offset = 12;
        while (offset + 8 <= stdout.length && stdout.toString('ascii', offset, offset + 4) !== 'data') {
            const size = stdout.readUInt32LE(offset + 4);
            offset += 8 + size + (size % 2);
        }
        if (offset + 8 >= stdout.length) throw Error();
        stdout.writeUInt32LE(stdout.length - offset - 8, offset + 4);
        return new Uint8Array(stdout);
    } catch { throw Error('未能截取当前句音频，请检查音轨和字幕时间'); }
}

export function registerCloudAudio(win: BrowserWindow) {
    const file = path.join(app.getPath('userData'), 'sentence-model.json');
    let busy = false;
    function settings() {
        try {
            const { cloudModel } = JSON.parse(fs.readFileSync(file, 'utf8'));
            return { cloudModel: typeof cloudModel === 'string' ? cloudModel : '' };
        } catch { return { cloudModel: '' }; }
    }
    function cloudService(model: string) {
        if (!model) throw Error('请先在设置 → 服务与资源 → 单句云端识别中选择云服务模型');
        const models = storeGet('models.openai.available').split(/[\n,]/).map(id => id.trim());
        if (!models.includes(model)) throw Error('该模型已不在云服务列表中，请重新选择');
        if (storeGet('apiKeys.openAi.apiFormat') !== 'openai') throw Error('单句识别需要 OpenAI 兼容的云服务，且支持 Responses 音频输入');
        const endpoint = storeGet('apiKeys.openAi.endpoint').trim();
        const key = storeGet('apiKeys.openAi.key').trim();
        if (!endpoint || !key) throw Error('请先在云服务中保存地址和 API Key');
        responsesUrl(endpoint);
        return { endpoint, key, model };
    }
    const handlers = {
        settings,
        selectModel(cloudModel: string) {
            cloudService(cloudModel);
            try {
                fs.writeFileSync(file + '.tmp', JSON.stringify({ cloudModel }));
                fs.renameSync(file + '.tmp', file);
            } catch { throw Error('无法保存识别模型，请检查目录写入权限'); }
            return { cloudModel };
        },
        async recognize(clip: Clip) {
            if (busy) throw Error('已有单句正在识别，请稍候');
            const { endpoint, key, model } = cloudService(settings().cloudModel);
            busy = true;
            try { return await upload(endpoint, model, key, await extract(clip), clip); }
            finally { busy = false; }
        },
    };
    win.webContents.ipc.handle(channel, async (event, { action, data }) => {
        if (event.senderFrame !== win.webContents.mainFrame || !Object.hasOwn(handlers, action)) throw Error('无效请求');
        try { return { value: await handlers[action as keyof Actions](data) }; }
        catch (error) { return { error: error instanceof Error ? error.message : '云端识别失败' }; }
    });
}
