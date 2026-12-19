import useSetting from '@/fronted/features/settings/settingsStore';
import toast from 'react-hot-toast';

/** 设置初始化后跟随系统，连续切换时等上一次保存完成再同步最终配色。 */
export function followSystemTheme() {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const currentTheme = () => media.matches ? 'dark' : 'light';
    let stopped = false;
    let saving = false;

    async function sync() {
        if (stopped || saving) return;
        const settings = useSetting.getState();
        const theme = currentTheme();
        if (settings.values.get('appearance.theme') === theme) return;
        saving = true;
        try {
            await settings.setSetting('appearance.theme', theme);
        } catch (error) {
            if (!stopped) toast.error(String(error));
        } finally {
            saving = false;
            if (!stopped && currentTheme() !== theme) void sync();
        }
    }
    media.addEventListener('change', sync);
    void sync();
    return () => {
        stopped = true;
        media.removeEventListener('change', sync);
    };
}
