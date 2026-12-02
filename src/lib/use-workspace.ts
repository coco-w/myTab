import { useCallback, useEffect, useState } from 'react';
import {
    changeWorkspace,
    readWorkspace,
    replaceWorkspace,
    subscribeWorkspace,
} from './storage.ts';
import type { Workspace } from './workspace.ts';

export function useWorkspace() {
    const [workspace, setWorkspace] = useState<Workspace | null>(null);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let mounted = true;
        const refresh = () => {
            void readWorkspace()
                .then((value) => {
                    if (mounted) {
                        setWorkspace(value);
                        setError('');
                    }
                })
                .catch((cause: unknown) => {
                    console.error('[myTab] 读取本地工作台失败', cause);
                    if (mounted)
                        setError(
                            '读取本地数据失败，请重新加载，或导入有效备份恢复。',
                        );
                });
        };
        const unsubscribe = subscribeWorkspace(refresh);
        refresh();
        return () => {
            mounted = false;
            unsubscribe();
        };
    }, []);

    const update = useCallback(
        async (transform: (current: Workspace) => Workspace) => {
            setSaving(true);
            try {
                setWorkspace(await changeWorkspace(transform));
            } finally {
                setSaving(false);
            }
        },
        [],
    );

    const replace = useCallback(async (value: Workspace) => {
        setSaving(true);
        try {
            setWorkspace(await replaceWorkspace(value));
            setError('');
        } finally {
            setSaving(false);
        }
    }, []);

    return { workspace, error, saving, update, replace };
}
