import { useRef, useState } from 'react';
import { AudioLines, Loader2 } from 'lucide-react';
import type { Sentence } from '@/common/types/SentenceC';
import { Popover, PopoverContent, PopoverTrigger } from '@/fronted/components/ui/popover';
import { Button } from '@/fronted/components/ui/button';
import useFile from '@/fronted/features/file-browser/fileStore';
import { playerActions } from '@/fronted/features/player/components/PlayerActions';
import { usePlayer } from '@/fronted/features/player/playerStore';
import { CAPTION_CARD_BUTTON_CLASS, CAPTION_CARD_IDLE_CLASS } from '@/fronted/features/player/components/captionCardShell';
import { subtitleContext } from './relay';
import { cloud } from './client';
import { saveCorrection } from './corrections';

export default function CloudButton({ sentence, text }: { sentence: Sentence; text: string }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [draft, setDraft] = useState(text);
    const [status, setStatus] = useState('');
    const [modelLabel, setModelLabel] = useState('');
    const pending = useRef(false);
    async function recognize() {
        if (pending.current) return;
        const { playbackPath, videoPath } = useFile.getState();
        const path = playbackPath || videoPath;
        if (!path) return setStatus('请先打开本地音视频文件');
        const { sentences, srtTender } = usePlayer.getState();
        const range = srtTender?.mapSeekTime(sentence);
        const start = range?.start ?? sentence.adjustedStart ?? sentence.start;
        const end = range?.end ?? sentence.adjustedEnd ?? sentence.end;
        pending.current = true;
        setBusy(true);
        setStatus('正在识别当前句…');
        try {
            setDraft(await cloud('recognize', { path, start, end, subtitle: text || sentence.textZH, ...subtitleContext(sentences, sentence) }));
            setStatus('请核对识别结果，应用后仅在本机修正显示');
        } catch (e) { setStatus((e as Error).message); }
        finally { pending.current = false; setBusy(false); }
    }
    function apply(value: string) {
        try { saveCorrection(sentence, value); setOpen(false); }
        catch { setStatus('本地存储不可用，未保存修改'); }
    }
    return <Popover open={open} onOpenChange={next => {
        if (next) {
            playerActions.setHoverRepeat(false);
            playerActions.pause();
            setModelLabel('');
            cloud('settings', undefined).then(s => setModelLabel(s.cloudModel ? 'Cloud Services · ' + s.cloudModel : '请先在设置 → 服务与资源 → 单句云端识别中选择模型'))
                .catch(e => setStatus(e.message));
        }
        setOpen(next);
    }}>
        <PopoverTrigger asChild>
            <button type="button" title="单句云端重识别" aria-label="单句云端重识别"
                className={CAPTION_CARD_BUTTON_CLASS + ' ' + CAPTION_CARD_IDLE_CLASS}>
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : <AudioLines className="size-3.5" />}
            </button>
        </PopoverTrigger>
        <PopoverContent side="top" align="end" className="w-96 max-w-[94vw] space-y-3 text-sm" onKeyDown={e => e.stopPropagation()}>
            <div className="font-medium">单句云端重识别</div>
            {modelLabel && <p className="text-xs break-all text-muted-foreground">{modelLabel}</p>}
            <p className="text-xs text-muted-foreground">将本句音频（前后各多取最多 1 秒）、本句及前后各最多 3 句字幕发送给所选服务，可能产生费用。仅识别本句，听不清处标为 [inaudible]。</p>
            <p className="max-h-24 overflow-auto break-words">原文　{sentence.text || sentence.textZH}</p>
            <textarea aria-label="修正文本" rows={3} disabled={busy} value={draft} onChange={e => setDraft(e.target.value)}
                className="w-full rounded-md border bg-background p-2 select-text" />
            <p role="status" className="select-text break-all text-xs text-muted-foreground">{status}</p>
            <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={recognize}>上传本句识别</Button>
                <Button type="button" size="sm" disabled={busy || !draft.trim()} onClick={() => apply(draft)}>应用</Button>
                <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => { setDraft(sentence.text); apply(''); }}>恢复原文</Button>
            </div>
        </PopoverContent>
    </Popover>;
}
