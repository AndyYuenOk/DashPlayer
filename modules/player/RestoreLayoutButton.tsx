import { Columns3 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/fronted/lib/utils';
import {
    CAPTION_CARD_BUTTON_CLASS,
    CAPTION_CARD_IDLE_CLASS,
} from '@/fronted/features/player/components/captionCardShell';

export default function RestoreLayoutButton({ onClick }: { onClick: () => void }) {
    const { i18n } = useTranslation();
    const label = /^zh(?:-|$)/i.test(i18n.language)
        ? '恢复布局（5∶2∶3）'
        : 'Restore layout (5∶2∶3)';

    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            onClick={onClick}
            className={cn(CAPTION_CARD_BUTTON_CLASS, CAPTION_CARD_IDLE_CLASS, 'cursor-pointer')}
        >
            <Columns3 aria-hidden className="w-3.5 h-3.5" />
        </button>
    );
}
