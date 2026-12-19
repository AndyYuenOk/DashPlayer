const STORAGE_KEY = 'dashplayer-last-playback-mode';

/** 记忆功能不可用时仍允许播放器正常切换模式。 */
export function getRememberedPlaybackMode(): string | null {
    try {
        return typeof window === 'undefined' ? null : window.localStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
}

export function rememberPlaybackMode(presetId: string): void {
    if (typeof window === 'undefined' || !presetId) return;
    try {
        if (window.localStorage.getItem(STORAGE_KEY) !== presetId) {
            window.localStorage.setItem(STORAGE_KEY, presetId);
        }
    } catch {
        // 存储被禁用或空间不足时，仍保留当前播放状态。
    }
}

/** 只在播放器仍为默认模式且目标预设已加载时恢复。 */
export function findRememberedPreset<T extends { id: string }>(activeId: string | null, presets: readonly T[]): T | undefined {
    if (activeId !== 'normal') return;
    const id = getRememberedPlaybackMode();
    if (id && id !== 'normal') return presets.find(preset => preset.id === id);
}
