import { PlaybackModeControls } from '@/fronted/features/player/components/PlaybackGlobalControls';
import { CONTROL_POPOVER_OFFSET_SINGLE_ROW_BAR } from '@/fronted/features/player/components/ControlPopover';

const BAR_CLASS = [
    'inline-flex items-center shrink-0 rounded-full bg-stone-200/70 dark:bg-neutral-700/70 backdrop-blur-sm p-[3px]',
    '[&_button]:!h-6 [&_button]:!rounded-full [&_button]:!px-1.5 [&_button]:!bg-transparent',
    '[&_button]:!text-stone-600 dark:[&_button]:!text-neutral-400',
    '[&_button:focus-visible]:outline-2 [&_button:focus-visible]:outline-primary',
    '[&_button:hover]:!bg-stone-300/60 dark:[&_button:hover]:!bg-neutral-600/60',
    '[&_button:hover]:!text-stone-900 dark:[&_button:hover]:!text-white',
].join(' ');

/** 普通模式下将播放预设和字幕轨道控件放在字幕操作栏。 */
export default function PlaybackModeBar() {
    return (
        <div className={BAR_CLASS}>
            <PlaybackModeControls popoverOffset={CONTROL_POPOVER_OFFSET_SINGLE_ROW_BAR} />
        </div>
    );
}
