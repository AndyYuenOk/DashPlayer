import { useEffect, useState } from 'react';
import { AudioLines } from 'lucide-react';
import { SettingRow } from '@/fronted/features/settings/components/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/fronted/components/ui/select';
import { cloud } from './client';

export default function CloudSettings({ models, saving }: { models: string[]; saving: boolean }) {
    const [status, setStatus] = useState('');
    const [busy, setBusy] = useState(true);
    const [selected, setSelected] = useState('');
    useEffect(() => {
        cloud('settings', undefined).then(s => setSelected(s.cloudModel))
            .catch(e => setStatus(e.message)).finally(() => setBusy(false));
    }, []);
    async function selectModel(model: string) {
        if (!model || model === selected) return;
        setBusy(true);
        try {
            const saved = await cloud('selectModel', model);
            setSelected(saved.cloudModel);
            setStatus('已保存，尚未发送音频');
        } catch (e) { setStatus((e as Error).message); }
        finally { setBusy(false); }
    }
    const missing = selected && !models.includes(selected);
    return <>
        <SettingRow title="单句云端识别" icon={AudioLines}
            description="仅手动识别时上传本句音频（前后各加最多 1 秒）及字幕（前后各加最多 3 句）。请选择支持 Responses 音频输入的模型。">
            <Select value={selected} disabled={busy || saving || !models.length} onValueChange={selectModel}>
                <SelectTrigger aria-label="单句云端识别模型" className="w-56"><SelectValue placeholder="选择云服务模型" /></SelectTrigger>
                <SelectContent>
                    {models.map(model => <SelectItem key={model} value={model}>{model}</SelectItem>)}
                    {missing && <SelectItem disabled value={selected}>{selected}（已移除）</SelectItem>}
                </SelectContent>
            </Select>
        </SettingRow>
        {missing && <p role="alert" className="text-xs text-destructive">该模型已从云服务移除，请重新选择。</p>}
        {!models.length && <p className="text-xs text-muted-foreground">在上方 Cloud Services 添加模型后即可在这里选择。</p>}
        {status && <p role="status" className="text-xs">{status}</p>}
    </>;
}
