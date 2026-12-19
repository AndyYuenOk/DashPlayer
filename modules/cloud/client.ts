import { channel, type Actions } from './relay';

// 使用主窗口专属通道，密钥和转写内容不经过通用 IPC 参数日志。
export async function cloud<K extends keyof Actions>(action: K, data: Actions[K][0]): Promise<Actions[K][1]> {
    const invoke = window.electron.call as unknown as (name: string, request: unknown) =>
        Promise<{ value: Actions[K][1]; error?: string }>;
    const result = await invoke(channel, { action, data });
    if (result.error) throw Error(result.error);
    return result.value;
}
