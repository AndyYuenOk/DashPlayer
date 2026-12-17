import useSetting from '@/fronted/features/settings/settingsStore';
import toast from 'react-hot-toast';

/** 设置快照加载后同步系统配色，返回取消监听的函数。 */
export function followSystemTheme() {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    /** 系统配色改变时同步运行时设置，保留两次变化之间的手动选择。 */
    function sync() {
        const settings = useSetting.getState();
        const theme = media.matches ? 'dark' : 'light';
        if (settings.values.get('appearance.theme') !== theme) {
            void settings.setSetting('appearance.theme', theme).catch(error => toast.error(String(error)));
        }
    }
    media.addEventListener('change', sync);
    sync();
    return () => media.removeEventListener('change', sync);
}
