import { StrictMode, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { SiteIcon } from './components/site-icon.tsx';
import { readActiveTab, type OpenTab } from './lib/tabs.ts';
import { usePageTheme } from './lib/use-page-theme.ts';
import { useWorkspace } from './lib/use-workspace.ts';
import { appendBookmarks, updateSpace } from './lib/workspace.ts';
import './styles.css';
import './popup.css';

function QuickSavePopup() {
    const { workspace, error, saving, update } = useWorkspace();
    const [tab, setTab] = useState<OpenTab | null>();
    const [tabError, setTabError] = useState('');
    const [spaceId, setSpaceId] = useState('');
    const [collectionId, setCollectionId] = useState('');
    const [savedCollectionId, setSavedCollectionId] = useState('');
    const [saveError, setSaveError] = useState('');
    usePageTheme(workspace?.settings.theme);

    useEffect(() => {
        let mounted = true;
        void readActiveTab()
            .then((result) => {
                if (mounted) setTab(result ?? null);
            })
            .catch((cause: unknown) => {
                console.error('[myTab] 快捷收藏读取当前网页失败', cause);
                if (mounted) setTabError('无法读取当前网页，请重新打开弹窗。');
            });
        return () => {
            mounted = false;
        };
    }, []);

    const space = spaceId
        ? workspace?.spaces.find((item) => item.id === spaceId)
        : (workspace?.spaces.find((item) => item.collections.length > 0) ??
          workspace?.spaces[0]);
    const collection = collectionId
        ? space?.collections.find((item) => item.id === collectionId)
        : space?.collections[0];
    const saved = Boolean(collection && savedCollectionId === collection.id);

    const save = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!tab || !space || !collection || saving || saved) return;
        setSaveError('');
        try {
            await update((current) =>
                updateSpace(current, space.id, (item) => {
                    // 同一工作台可以同时编辑，写入前确认选中的分组仍然存在。
                    if (
                        !item.collections.some(
                            (group) => group.id === collection.id,
                        )
                    ) {
                        throw new Error('选中的分组已删除，请重新选择。');
                    }
                    return {
                        ...item,
                        collections: item.collections.map((group) =>
                            group.id === collection.id
                                ? appendBookmarks(group, [tab])
                                : group,
                        ),
                    };
                }),
            );
            setSavedCollectionId(collection.id);
        } catch (cause) {
            console.error('[myTab] 快捷收藏保存失败', cause);
            setSaveError(
                cause instanceof Error ? cause.message : '保存失败，请重试。',
            );
        }
    };

    return (
        <main className="quick-save">
            <header className="quick-save-header">
                <h1>收藏当前网页</h1>
                <a href="./index.html" target="_blank" rel="noreferrer">
                    打开工作台
                </a>
            </header>
            {tabError || error ? (
                <p className="form-error" role="alert">
                    {tabError || error}
                </p>
            ) : tab === null ? (
                <p className="quick-save-note">
                    请打开一个 HTTP 或 HTTPS 网页后再收藏。
                </p>
            ) : !tab || !workspace ? (
                <p className="quick-save-note" role="status">
                    正在读取当前网页和分组…
                </p>
            ) : (
                <>
                    <div className="quick-save-page">
                        <SiteIcon url={tab.url} iconUrl={tab.iconUrl} />
                        <div>
                            <strong title={tab.title}>{tab.title}</strong>
                            <span title={tab.url}>{new URL(tab.url).host}</span>
                        </div>
                    </div>
                    <form
                        className="quick-save-form"
                        onSubmit={(event) => {
                            void save(event);
                        }}
                    >
                        <fieldset disabled={saving}>
                            <label className="field-label">
                                工作空间
                                <select
                                    value={space?.id ?? ''}
                                    onChange={(event) => {
                                        setSpaceId(event.target.value);
                                        setCollectionId('');
                                        setSaveError('');
                                    }}
                                >
                                    <option value="" disabled>
                                        选择工作空间
                                    </option>
                                    {workspace.spaces.map((item) => (
                                        <option key={item.id} value={item.id}>
                                            {item.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="field-label">
                                分组
                                <select
                                    value={collection?.id ?? ''}
                                    disabled={!space?.collections.length}
                                    onChange={(event) => {
                                        setCollectionId(event.target.value);
                                        setSaveError('');
                                    }}
                                >
                                    <option value="" disabled>
                                        {space && !space.collections.length
                                            ? '暂无分组'
                                            : '选择分组'}
                                    </option>
                                    {space?.collections.map((item) => (
                                        <option key={item.id} value={item.id}>
                                            {item.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {space && !space.collections.length && (
                                <p className="quick-save-note">
                                    在工作台中新建分组后即可收藏。
                                </p>
                            )}
                            {saveError && (
                                <p className="form-error" role="alert">
                                    {saveError}
                                </p>
                            )}
                            <button
                                className="button primary"
                                type="submit"
                                disabled={!collection || saved}
                            >
                                {saving
                                    ? '保存中…'
                                    : saved
                                      ? '已收藏'
                                      : '添加到分组'}
                            </button>
                            {saved && (
                                <p className="sr-only" role="status">
                                    网页已保存到「{collection?.name}」。
                                </p>
                            )}
                        </fieldset>
                    </form>
                </>
            )}
        </main>
    );
}

createRoot(document.getElementById('root')!).render(
    <StrictMode>
        <QuickSavePopup />
    </StrictMode>,
);
