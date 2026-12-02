import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type DragEvent,
    type ReactNode,
} from 'react';
import {
    ArrowDown,
    ArrowUp,
    ArrowUpRight,
    Check,
    ChevronRight,
    Command,
    Download,
    ExternalLink,
    Folder,
    FolderPlus,
    GripVertical,
    LayoutGrid,
    List,
    Maximize2,
    Minimize2,
    MoreHorizontal,
    PanelLeftClose,
    PanelLeftOpen,
    PanelRight,
    Plus,
    Search,
    Settings2,
    SquareArrowOutUpRight,
    Trash2,
    X,
} from 'lucide-react';
import { EditorDialog, type Editor } from './components/editor-dialog.tsx';
import { spaceIcons } from './components/space-icons.ts';
import {
    appendBookmarks,
    moveBookmark,
    parseBackup,
    reorderCollection,
    updateSpace,
    type Collection,
    type Workspace,
} from './lib/workspace.ts';
import { isExtension } from './lib/storage.ts';
import {
    openCollection,
    readOpenTabs,
    subscribeTabs,
    type OpenTab,
} from './lib/tabs.ts';
import { useWorkspace } from './lib/use-workspace.ts';

type Dragged = { kind: 'bookmark' | 'collection' | 'tab'; id: string };

function SiteIcon({ url, iconUrl }: { url: string; iconUrl?: string }) {
    const [failedIcon, setFailedIcon] = useState<string>();
    const hostname = new URL(url).hostname.replace(/^www\./, '');
    return (
        <span className="site-icon" aria-hidden="true">
            {iconUrl && failedIcon !== iconUrl ? (
                <img
                    src={iconUrl}
                    alt=""
                    width={18}
                    height={18}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    draggable={false}
                    onError={() => setFailedIcon(iconUrl)}
                />
            ) : (
                hostname[0]?.toUpperCase()
            )}
        </span>
    );
}

function Menu({ label, children }: { label: string; children: ReactNode }) {
    return (
        <details
            className="menu"
            onClick={(event) => {
                if (
                    event.target instanceof Element &&
                    event.target.closest('button')
                )
                    event.currentTarget.removeAttribute('open');
            }}
        >
            <summary className="icon-button" aria-label={label}>
                <MoreHorizontal size={18} />
            </summary>
            <div className="menu-panel">{children}</div>
        </details>
    );
}

export default function WorkspacePage() {
    const { workspace, error, saving, update, replace } = useWorkspace();
    const [activeSpaceId, setActiveSpaceId] = useState('daily');
    const [query, setQuery] = useState('');
    const [tabQuery, setTabQuery] = useState('');
    const [zen, setZen] = useState(false);
    const [view, setView] = useState<'grid' | 'list'>('grid');
    const [editor, setEditor] = useState<Editor | null>(null);
    const [themeDraft, setThemeDraft] =
        useState<Workspace['settings']['theme']>();
    const [editorSpaceId, setEditorSpaceId] = useState<string | null>(null);
    const [openTabs, setOpenTabs] = useState<OpenTab[]>([]);
    const [tabsError, setTabsError] = useState('');
    const [selectedTabs, setSelectedTabs] = useState<Set<number>>(new Set());
    const [toast, setToast] = useState('');
    const [dragged, setDragged] = useState<Dragged | null>(null);
    const [dropTarget, setDropTarget] = useState<string | null>(null);
    const searchInput = useRef<HTMLInputElement>(null);
    const importInput = useRef<HTMLInputElement>(null);
    const sidebarCollapsed = workspace?.settings.sidebarCollapsed ?? false;
    const tabsVisible = Boolean(workspace?.settings.showTabsPanel) && !zen;
    // 只在设置弹窗中预览，导入等其他弹窗仍使用已保存主题。
    const theme =
        (editor?.kind === 'settings' ? themeDraft : undefined) ??
        workspace?.settings.theme ??
        'system';

    const notify = useCallback((message: string) => setToast(message), []);
    useEffect(() => {
        if (!toast) return;
        const timer = window.setTimeout(() => setToast(''), 6000);
        return () => window.clearTimeout(timer);
    }, [toast]);

    useLayoutEffect(() => {
        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const apply = () => {
            document.documentElement.dataset.theme =
                theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
        };
        apply();
        media.addEventListener('change', apply);
        return () => media.removeEventListener('change', apply);
    }, [theme]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (editor) return;
            if (
                (event.metaKey || event.ctrlKey) &&
                event.key.toLowerCase() === 'k'
            ) {
                event.preventDefault();
                searchInput.current?.focus();
            }
            if (event.key === 'Escape') {
                setZen(false);
                setQuery('');
            }
        };
        window.addEventListener('keydown', onKey);
        const onClick = (event: MouseEvent) => {
            document
                .querySelectorAll<HTMLDetailsElement>('details.menu[open]')
                .forEach((menu) => {
                    if (
                        event.target instanceof Node &&
                        !menu.contains(event.target)
                    )
                        menu.open = false;
                });
        };
        window.addEventListener('click', onClick);
        return () => {
            window.removeEventListener('keydown', onKey);
            window.removeEventListener('click', onClick);
        };
    }, [editor]);

    useEffect(() => {
        // 面板关闭或进入专注模式时取消订阅，不继续读取浏览器标签页。
        if (!tabsVisible) return;
        let mounted = true;
        let initialized = false;
        const refresh = () => {
            void readOpenTabs()
                .then((tabs) => {
                    if (!mounted) return;
                    setOpenTabs(tabs);
                    const firstLoad = !initialized;
                    setSelectedTabs(
                        (previous) =>
                            new Set(
                                tabs
                                    .filter(
                                        (tab) =>
                                            firstLoad || previous.has(tab.id),
                                    )
                                    .map((tab) => tab.id),
                            ),
                    );
                    initialized = true;
                    setTabsError('');
                })
                .catch((cause: unknown) => {
                    console.error('[myTab] 读取当前标签页失败', cause);
                    if (mounted)
                        setTabsError(
                            '暂时无法读取标签页，请重新加载扩展后重试。',
                        );
                });
        };
        refresh();
        const unsubscribe = subscribeTabs(refresh);
        return () => {
            mounted = false;
            unsubscribe();
        };
    }, [tabsVisible]);

    const commit = async (
        transform: (current: Workspace) => Workspace,
    ): Promise<boolean> => {
        try {
            await update(transform);
            return true;
        } catch (cause) {
            console.error('[myTab] 保存工作台失败', cause);
            notify(cause instanceof Error ? cause.message : '保存失败，请重试');
            return false;
        }
    };

    const exportBackup = () => {
        if (!workspace) return;
        const url = URL.createObjectURL(
            new Blob([JSON.stringify(workspace, null, 2)], {
                type: 'application/json',
            }),
        );
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `mytab-backup-${new Date().toISOString().slice(0, 10)}.json`;
        anchor.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        notify('备份已导出');
    };

    const importFile = async (file: File | undefined) => {
        if (!file) return;
        try {
            if (file.size > 10 * 1024 * 1024)
                throw new Error('备份文件超过 10 MB，请选择较小的文件');
            const { format, workspace: value } = parseBackup(await file.text());
            if (!workspace) {
                // 损坏的本地数据也能通过校验后的备份恢复，不提前覆盖原始数据。
                if (
                    window.confirm(
                        '导入将替换当前全部本地数据，确认恢复这个备份吗？',
                    )
                )
                    await replace(value);
            } else setEditor({ kind: 'import', value, format });
        } catch (cause) {
            console.error('[myTab] 导入备份失败', cause);
            notify(
                '导入失败：请检查文件大小、备份版本和数据格式。当前数据已保留。',
            );
        } finally {
            if (importInput.current) importInput.current.value = '';
        }
    };

    const fileInput = (
        <input
            ref={importInput}
            hidden
            type="file"
            accept="application/json,.json"
            aria-label="选择 myTab 或 TabTab 备份文件"
            onChange={(event) => {
                void importFile(event.target.files?.[0]);
            }}
        />
    );
    if (!workspace)
        return (
            <main className="startup">
                <img src="./icon.svg" width="52" height="52" alt="myTab" />
                <h1>myTab</h1>
                <p role={error ? 'alert' : 'status'}>
                    {error || '正在整理你的工作台…'}
                </p>
                {error && (
                    <div className="flex gap-2">
                        <button
                            className="button secondary"
                            onClick={() => window.location.reload()}
                        >
                            重新加载
                        </button>
                        <button
                            className="button primary"
                            onClick={() => importInput.current?.click()}
                        >
                            导入备份恢复
                        </button>
                    </div>
                )}
                {fileInput}
                {toast && <p role="alert">{toast}</p>}
            </main>
        );

    const space =
        workspace.spaces.find((item) => item.id === activeSpaceId) ??
        workspace.spaces[0];
    if (!space) return null;
    const editingSpace =
        workspace.spaces.find((item) => item.id === editorSpaceId) ?? space;
    const search = query.trim().toLocaleLowerCase();
    const groups = (search ? workspace.spaces : [space]).flatMap((item) =>
        item.collections
            .map((collection) => ({
                space: item,
                collection,
                bookmarks: collection.bookmarks.filter(
                    (bookmark) =>
                        !search ||
                        `${item.name} ${collection.name} ${bookmark.title} ${bookmark.url}`
                            .toLocaleLowerCase()
                            .includes(search),
                ),
            }))
            .filter((group) => !search || group.bookmarks.length > 0),
    );
    const bookmarkCount = space.collections.reduce(
        (sum, collection) => sum + collection.bookmarks.length,
        0,
    );
    const resultCount = groups.reduce(
        (sum, group) => sum + group.bookmarks.length,
        0,
    );
    const visibleTabs = openTabs.filter((tab) =>
        `${tab.title} ${tab.url}`
            .toLocaleLowerCase()
            .includes(tabQuery.trim().toLocaleLowerCase()),
    );
    const selectedOpenTabs = openTabs.filter((tab) => selectedTabs.has(tab.id));
    const currentEditor =
        editor?.kind === 'save-tabs'
            ? {
                  ...editor,
                  // 保存框打开后仍可补齐刚加载的图标，只匹配用户选中的原始网址。
                  tabs: editor.tabs.map((tab) => {
                      if (tab.iconUrl) return tab;
                      const latest = openTabs.find(
                          (item) => item.id === tab.id && item.url === tab.url,
                      );
                      return latest?.iconUrl
                          ? { ...tab, iconUrl: latest.iconUrl }
                          : tab;
                  }),
              }
            : editor;

    const edit = (value: Editor, inSpace = space.id) => {
        setEditorSpaceId(inSpace);
        setEditor(value);
    };
    const chooseSpace = (id: string) => {
        setActiveSpaceId(id);
        setQuery('');
    };
    const beginDrag = (event: DragEvent, value: Dragged) => {
        event.dataTransfer.setData(
            'application/x-mytab',
            JSON.stringify(value),
        );
        event.dataTransfer.effectAllowed =
            value.kind === 'tab' ? 'copy' : 'move';
        setDragged(value);
    };
    const endDrag = () => {
        setDragged(null);
        setDropTarget(null);
    };
    const drop = async (
        event: DragEvent,
        collectionId: string,
        beforeId?: string,
    ) => {
        event.preventDefault();
        event.stopPropagation();
        if (!dragged || search) return;
        const value = dragged;
        endDrag();
        await commit((current) =>
            updateSpace(current, space.id, (item) => {
                if (value.kind === 'bookmark')
                    return moveBookmark(item, value.id, collectionId, beforeId);
                if (value.kind === 'collection')
                    return reorderCollection(item, value.id, collectionId);
                const tab = openTabs.find(
                    (item) => String(item.id) === value.id,
                );
                return tab
                    ? {
                          ...item,
                          collections: item.collections.map((collection) =>
                              collection.id === collectionId
                                  ? appendBookmarks(collection, [tab])
                                  : collection,
                          ),
                      }
                    : item;
            }),
        );
    };
    const openAll = async (collection: Collection) => {
        try {
            await openCollection(
                collection.bookmarks.map((bookmark) => bookmark.url),
            );
            notify(`已打开 ${collection.bookmarks.length} 个标签页`);
        } catch (cause) {
            console.error('[myTab] 批量打开失败', cause);
            notify(cause instanceof Error ? cause.message : '打开失败，请重试');
        }
    };

    return (
        <div
            className={`app-shell ${zen ? 'zen' : ''}`}
            data-sidebar-collapsed={sidebarCollapsed}
            data-tabs-open={tabsVisible}
        >
            <aside className="sidebar" id="space-sidebar" aria-label="工作空间">
                <a
                    className="brand"
                    href="./index.html"
                    aria-label="myTab 首页"
                >
                    <img src="./icon.svg" width="28" height="28" alt="" />
                    <span>myTab</span>
                </a>
                <div className="sidebar-heading">
                    <span>工作空间</span>
                    <span className="subtle-count">
                        {workspace.spaces.length}
                    </span>
                </div>
                <nav className="space-nav">
                    {workspace.spaces.map((item) => {
                        const { Icon } = spaceIcons[item.icon];
                        return (
                            <div
                                className={`space-item ${item.id === space.id ? 'active' : ''}`}
                                data-accent={item.accent}
                                key={item.id}
                            >
                                <button
                                    className="space-select"
                                    onClick={() => chooseSpace(item.id)}
                                    aria-label={item.name}
                                    title={item.name}
                                    aria-current={
                                        item.id === space.id
                                            ? 'page'
                                            : undefined
                                    }
                                >
                                    <Icon
                                        className="space-icon"
                                        size={18}
                                        aria-hidden="true"
                                    />
                                    <span className="space-name">
                                        {item.name}
                                    </span>
                                    <span className="space-count">
                                        {item.collections.reduce(
                                            (sum, collection) =>
                                                sum +
                                                collection.bookmarks.length,
                                            0,
                                        )}
                                    </span>
                                </button>
                                <Menu label={`管理空间 ${item.name}`}>
                                    <button
                                        onClick={() =>
                                            edit(
                                                { kind: 'space', value: item },
                                                item.id,
                                            )
                                        }
                                    >
                                        编辑空间
                                    </button>
                                    <button
                                        className="text-danger"
                                        disabled={workspace.spaces.length === 1}
                                        onClick={() =>
                                            edit(
                                                {
                                                    kind: 'delete',
                                                    target: 'space',
                                                    id: item.id,
                                                    name: item.name,
                                                },
                                                item.id,
                                            )
                                        }
                                    >
                                        删除空间
                                    </button>
                                </Menu>
                            </div>
                        );
                    })}
                </nav>
                <button
                    className="create-space"
                    aria-label="创建新空间"
                    title="创建新空间"
                    onClick={() => edit({ kind: 'space' })}
                >
                    <Plus size={17} />
                    <span>创建新空间</span>
                </button>
            </aside>

            <div className="workspace-shell">
                <header className="topbar">
                    <div className="breadcrumb">
                        <button
                            className="icon-button"
                            aria-label={
                                sidebarCollapsed || zen
                                    ? '展开工作空间栏'
                                    : '收起工作空间栏'
                            }
                            title={
                                sidebarCollapsed || zen
                                    ? '展开工作空间栏'
                                    : '收起工作空间栏'
                            }
                            aria-expanded={!sidebarCollapsed && !zen}
                            aria-controls="space-sidebar"
                            disabled={saving}
                            onClick={() => {
                                if (zen) setZen(false);
                                void commit((current) => ({
                                    ...current,
                                    settings: {
                                        ...current.settings,
                                        sidebarCollapsed: zen
                                            ? false
                                            : !current.settings
                                                  .sidebarCollapsed,
                                    },
                                }));
                            }}
                        >
                            {sidebarCollapsed || zen ? (
                                <PanelLeftOpen size={18} />
                            ) : (
                                <PanelLeftClose size={18} />
                            )}
                        </button>
                        <h1>{search ? '搜索结果' : space.name}</h1>
                        <span className="workspace-count">
                            {search
                                ? `${resultCount} 个链接`
                                : `${space.collections.length} 个分组 · ${bookmarkCount} 个链接`}
                        </span>
                    </div>
                    <div className="topbar-actions">
                        <button
                            className="icon-button"
                            aria-label={zen ? '退出专注模式' : '进入专注模式'}
                            title={zen ? '退出专注模式（Esc）' : '专注模式'}
                            aria-pressed={zen}
                            onClick={() => setZen(!zen)}
                        >
                            {zen ? (
                                <Minimize2 size={17} />
                            ) : (
                                <Maximize2 size={17} />
                            )}
                        </button>
                        <button
                            className="icon-button"
                            aria-label="偏好设置"
                            title="偏好设置"
                            onClick={() => edit({ kind: 'settings' })}
                        >
                            <Settings2 size={17} />
                        </button>
                        <button
                            className={`icon-button panel-toggle ${tabsVisible ? 'selected' : ''}`}
                            aria-label={
                                tabsVisible
                                    ? '关闭当前标签页栏'
                                    : '显示当前标签页栏'
                            }
                            title={
                                tabsVisible
                                    ? '关闭当前标签页栏'
                                    : '显示当前标签页栏'
                            }
                            aria-expanded={tabsVisible}
                            aria-controls="open-tabs-panel"
                            disabled={saving}
                            onClick={() => {
                                if (zen) setZen(false);
                                void commit((current) => ({
                                    ...current,
                                    settings: {
                                        ...current.settings,
                                        showTabsPanel: zen
                                            ? true
                                            : !current.settings.showTabsPanel,
                                    },
                                }));
                            }}
                        >
                            <PanelRight size={18} />
                        </button>
                    </div>
                </header>
                <main className="workspace-main" id="main-content">
                    {error && (
                        <p className="form-error" role="alert">
                            {error}
                        </p>
                    )}
                    <div className="workspace-toolbar">
                        <label className="search-field">
                            <Search size={18} />
                            <input
                                ref={searchInput}
                                value={query}
                                onChange={(event) =>
                                    setQuery(event.target.value)
                                }
                                placeholder="搜索所有空间的收藏…"
                                aria-label="搜索全部空间的收藏"
                            />
                            {query ? (
                                <button
                                    className="icon-button"
                                    aria-label="清除搜索"
                                    onClick={() => setQuery('')}
                                >
                                    <X size={15} />
                                </button>
                            ) : (
                                <kbd>
                                    <Command size={11} /> K
                                </kbd>
                            )}
                        </label>
                        <div className="view-switch" aria-label="链接显示方式">
                            <button
                                className={view === 'grid' ? 'selected' : ''}
                                onClick={() => setView('grid')}
                                aria-label="宫格视图"
                                aria-pressed={view === 'grid'}
                            >
                                <LayoutGrid size={17} />
                            </button>
                            <button
                                className={view === 'list' ? 'selected' : ''}
                                onClick={() => setView('list')}
                                aria-label="列表视图"
                                aria-pressed={view === 'list'}
                            >
                                <List size={18} />
                            </button>
                        </div>
                        <button
                            className="button primary add-collection"
                            onClick={() => edit({ kind: 'collection' })}
                        >
                            <Plus size={17} />
                            <span>新建分组</span>
                        </button>
                    </div>

                    <div className={`collections view-${view}`}>
                        {groups.map(
                            ({ space: groupSpace, collection, bookmarks }) => (
                                <section
                                    key={collection.id}
                                    className={`collection ${dropTarget === collection.id ? 'drop-target' : ''}`}
                                    aria-label={collection.name}
                                    onDragOver={(event) => {
                                        if (dragged && !search) {
                                            event.preventDefault();
                                            setDropTarget(collection.id);
                                        }
                                    }}
                                    onDrop={(event) => {
                                        void drop(event, collection.id);
                                    }}
                                >
                                    <div className="collection-heading">
                                        <div className="collection-name">
                                            <span
                                                className="collection-drag"
                                                draggable={!search}
                                                onDragStart={(event) =>
                                                    beginDrag(event, {
                                                        kind: 'collection',
                                                        id: collection.id,
                                                    })
                                                }
                                                onDragEnd={endDrag}
                                                title="拖动调整分组顺序"
                                            >
                                                <GripVertical size={17} />
                                            </span>
                                            <span className="folder-icon">
                                                <Folder
                                                    size={17}
                                                    strokeWidth={1.8}
                                                />
                                            </span>
                                            <h2>{collection.name}</h2>
                                            <span className="collection-count">
                                                {collection.bookmarks.length}
                                            </span>
                                            {search && (
                                                <button
                                                    className="search-space"
                                                    onClick={() =>
                                                        chooseSpace(
                                                            groupSpace.id,
                                                        )
                                                    }
                                                >
                                                    {groupSpace.name}
                                                    <ChevronRight size={12} />
                                                </button>
                                            )}
                                        </div>
                                        <div className="collection-actions">
                                            <button
                                                className="icon-button open-all"
                                                title="打开分组内全部链接"
                                                aria-label={`打开 ${collection.name} 的全部链接`}
                                                disabled={
                                                    !collection.bookmarks.length
                                                }
                                                onClick={() => {
                                                    void openAll(collection);
                                                }}
                                            >
                                                <SquareArrowOutUpRight
                                                    size={15}
                                                />
                                            </button>
                                            <Menu
                                                label={`管理分组 ${collection.name}`}
                                            >
                                                <button
                                                    onClick={() =>
                                                        edit(
                                                            {
                                                                kind: 'collection',
                                                                value: collection,
                                                            },
                                                            groupSpace.id,
                                                        )
                                                    }
                                                >
                                                    重命名分组
                                                </button>
                                                <button
                                                    disabled={
                                                        groupSpace
                                                            .collections[0]
                                                            ?.id ===
                                                        collection.id
                                                    }
                                                    onClick={() => {
                                                        const previous =
                                                            groupSpace
                                                                .collections[
                                                                groupSpace.collections.findIndex(
                                                                    (item) =>
                                                                        item.id ===
                                                                        collection.id,
                                                                ) - 1
                                                            ];
                                                        if (previous)
                                                            void commit(
                                                                (current) =>
                                                                    updateSpace(
                                                                        current,
                                                                        groupSpace.id,
                                                                        (
                                                                            item,
                                                                        ) =>
                                                                            reorderCollection(
                                                                                item,
                                                                                collection.id,
                                                                                previous.id,
                                                                            ),
                                                                    ),
                                                            );
                                                    }}
                                                >
                                                    <ArrowUp size={14} />
                                                    上移分组
                                                </button>
                                                <button
                                                    disabled={
                                                        groupSpace.collections.at(
                                                            -1,
                                                        )?.id === collection.id
                                                    }
                                                    onClick={() => {
                                                        const next =
                                                            groupSpace
                                                                .collections[
                                                                groupSpace.collections.findIndex(
                                                                    (item) =>
                                                                        item.id ===
                                                                        collection.id,
                                                                ) + 1
                                                            ];
                                                        if (next)
                                                            void commit(
                                                                (current) =>
                                                                    updateSpace(
                                                                        current,
                                                                        groupSpace.id,
                                                                        (
                                                                            item,
                                                                        ) =>
                                                                            reorderCollection(
                                                                                item,
                                                                                next.id,
                                                                                collection.id,
                                                                            ),
                                                                    ),
                                                            );
                                                    }}
                                                >
                                                    <ArrowDown size={14} />
                                                    下移分组
                                                </button>
                                                <button
                                                    className="text-danger"
                                                    onClick={() =>
                                                        edit(
                                                            {
                                                                kind: 'delete',
                                                                target: 'collection',
                                                                id: collection.id,
                                                                name: collection.name,
                                                            },
                                                            groupSpace.id,
                                                        )
                                                    }
                                                >
                                                    <Trash2 size={14} />
                                                    删除分组
                                                </button>
                                            </Menu>
                                        </div>
                                    </div>
                                    <div className="bookmark-grid">
                                        {bookmarks.map((bookmark) => (
                                            <article
                                                className={`bookmark ${dragged?.id === bookmark.id ? 'dragging' : ''}`}
                                                key={bookmark.id}
                                                draggable={!search}
                                                onDragStart={(event) =>
                                                    beginDrag(event, {
                                                        kind: 'bookmark',
                                                        id: bookmark.id,
                                                    })
                                                }
                                                onDragEnd={endDrag}
                                                onDragOver={(event) => {
                                                    if (
                                                        dragged?.kind ===
                                                        'bookmark'
                                                    ) {
                                                        event.preventDefault();
                                                        event.stopPropagation();
                                                        setDropTarget(
                                                            collection.id,
                                                        );
                                                    }
                                                }}
                                                onDrop={(event) => {
                                                    if (
                                                        dragged?.kind ===
                                                        'bookmark'
                                                    )
                                                        void drop(
                                                            event,
                                                            collection.id,
                                                            bookmark.id,
                                                        );
                                                }}
                                            >
                                                <a
                                                    href={bookmark.url}
                                                    target={
                                                        workspace.settings
                                                            .openInNewTab
                                                            ? '_blank'
                                                            : undefined
                                                    }
                                                    rel="noreferrer"
                                                    title={bookmark.url}
                                                    draggable={false}
                                                >
                                                    <SiteIcon
                                                        url={bookmark.url}
                                                        iconUrl={
                                                            bookmark.iconUrl
                                                        }
                                                    />
                                                    <span className="bookmark-copy">
                                                        <strong>
                                                            {bookmark.title}
                                                        </strong>
                                                        <span>
                                                            {new URL(
                                                                bookmark.url,
                                                            ).hostname.replace(
                                                                /^www\./,
                                                                '',
                                                            )}
                                                        </span>
                                                    </span>
                                                    <ArrowUpRight
                                                        className="bookmark-arrow"
                                                        size={14}
                                                    />
                                                </a>
                                                <Menu
                                                    label={`管理链接 ${bookmark.title}`}
                                                >
                                                    <button
                                                        onClick={() =>
                                                            edit(
                                                                {
                                                                    kind: 'bookmark',
                                                                    collectionId:
                                                                        collection.id,
                                                                    value: bookmark,
                                                                },
                                                                groupSpace.id,
                                                            )
                                                        }
                                                    >
                                                        编辑 / 移动链接
                                                    </button>
                                                    <button
                                                        className="text-danger"
                                                        onClick={() =>
                                                            edit(
                                                                {
                                                                    kind: 'delete',
                                                                    target: 'bookmark',
                                                                    id: bookmark.id,
                                                                    name: bookmark.title,
                                                                    collectionId:
                                                                        collection.id,
                                                                },
                                                                groupSpace.id,
                                                            )
                                                        }
                                                    >
                                                        删除链接
                                                    </button>
                                                </Menu>
                                            </article>
                                        ))}
                                        <button
                                            className="add-bookmark"
                                            onClick={() =>
                                                edit(
                                                    {
                                                        kind: 'bookmark',
                                                        collectionId:
                                                            collection.id,
                                                    },
                                                    groupSpace.id,
                                                )
                                            }
                                        >
                                            <Plus size={16} />
                                            <span>添加链接</span>
                                        </button>
                                    </div>
                                </section>
                            ),
                        )}
                        {!groups.length && (
                            <div className="empty-workspace">
                                <span className="empty-icon">
                                    {search ? (
                                        <Search size={30} />
                                    ) : (
                                        <FolderPlus size={30} />
                                    )}
                                </span>
                                <h2>
                                    {search ? '没有找到匹配的链接' : '暂无分组'}
                                </h2>
                                <p>
                                    {search
                                        ? '试试其他关键词。'
                                        : '创建分组后可以添加链接或保存当前标签页。'}
                                </p>
                                <button
                                    className="button primary"
                                    onClick={() =>
                                        search
                                            ? setQuery('')
                                            : edit({ kind: 'collection' })
                                    }
                                >
                                    {search ? '清除搜索' : '创建第一个分组'}
                                    <Plus size={16} />
                                </button>
                            </div>
                        )}
                    </div>
                </main>
            </div>

            {tabsVisible && (
                <aside
                    className="tabs-panel"
                    id="open-tabs-panel"
                    aria-label="当前标签页"
                >
                    <div className="tabs-panel-heading">
                        <div>
                            <h2>当前标签页</h2>
                            <span className="subtle-count">
                                {openTabs.length}
                            </span>
                        </div>
                        <button
                            className="icon-button"
                            title="关闭当前标签页栏"
                            aria-label="关闭当前标签页栏"
                            disabled={saving}
                            onClick={() =>
                                void commit((current) => ({
                                    ...current,
                                    settings: {
                                        ...current.settings,
                                        showTabsPanel: false,
                                    },
                                }))
                            }
                        >
                            <X size={17} />
                        </button>
                    </div>
                    <label className="search-field tabs-search">
                        <Search size={15} />
                        <input
                            aria-label="搜索当前标签页"
                            value={tabQuery}
                            onChange={(event) =>
                                setTabQuery(event.target.value)
                            }
                            placeholder="查找打开的标签页…"
                        />
                    </label>
                    {isExtension && openTabs.length > 0 && (
                        <div className="tabs-selection">
                            <label>
                                <input
                                    type="checkbox"
                                    checked={
                                        visibleTabs.length > 0 &&
                                        visibleTabs.every((tab) =>
                                            selectedTabs.has(tab.id),
                                        )
                                    }
                                    onChange={(event) => {
                                        const checked = event.target.checked;
                                        setSelectedTabs((previous) => {
                                            const next = new Set(previous);
                                            for (const tab of visibleTabs) {
                                                if (checked) next.add(tab.id);
                                                else next.delete(tab.id);
                                            }
                                            return next;
                                        });
                                    }}
                                />
                                全选{tabQuery ? '搜索结果' : ''}
                            </label>
                            <span>已选 {selectedTabs.size} 项</span>
                        </div>
                    )}
                    <div className="open-tabs">
                        {visibleTabs.map((tab) => (
                            <div
                                className="open-tab"
                                key={tab.id}
                                draggable
                                onDragStart={(event) =>
                                    beginDrag(event, {
                                        kind: 'tab',
                                        id: String(tab.id),
                                    })
                                }
                                onDragEnd={endDrag}
                            >
                                <input
                                    type="checkbox"
                                    aria-label={`选择标签页 ${tab.title}`}
                                    checked={selectedTabs.has(tab.id)}
                                    onChange={(event) => {
                                        const checked = event.target.checked;
                                        setSelectedTabs((previous) => {
                                            const next = new Set(previous);
                                            if (checked) next.add(tab.id);
                                            else next.delete(tab.id);
                                            return next;
                                        });
                                    }}
                                />
                                <button
                                    className="open-tab-link"
                                    title={tab.url}
                                    onClick={() => {
                                        void chrome.tabs
                                            .update(tab.id, { active: true })
                                            .catch((cause: unknown) => {
                                                console.error(
                                                    '[myTab] 切换标签页失败',
                                                    cause,
                                                );
                                                notify(
                                                    '这个标签页已关闭，请重新选择',
                                                );
                                            });
                                    }}
                                >
                                    <SiteIcon
                                        url={tab.url}
                                        iconUrl={tab.iconUrl}
                                    />
                                    <span>
                                        <strong>{tab.title}</strong>
                                        <small>
                                            {new URL(tab.url).hostname.replace(
                                                /^www\./,
                                                '',
                                            )}
                                        </small>
                                    </span>
                                    <ExternalLink size={12} />
                                </button>
                            </div>
                        ))}
                        {(!isExtension ||
                            !openTabs.length ||
                            (!visibleTabs.length && tabQuery) ||
                            tabsError) && (
                            <div className="tabs-empty">
                                <h3>
                                    {tabsError
                                        ? '读取标签页失败'
                                        : !isExtension
                                          ? '网页预览模式'
                                          : tabQuery
                                            ? '没有匹配的标签页'
                                            : '没有打开的网页'}
                                </h3>
                                <p>
                                    {tabsError ||
                                        (!isExtension
                                            ? '在 Edge 或 Chrome 中加载扩展后，可查看当前窗口的标签页。'
                                            : tabQuery
                                              ? '换一个关键词再试试。'
                                              : '打开一些网页，它们就会出现在这里。')}
                                </p>
                            </div>
                        )}
                    </div>
                    <div className="tabs-bottom">
                        <button
                            className="button primary save-tabs"
                            disabled={!selectedOpenTabs.length}
                            onClick={() =>
                                edit({
                                    kind: 'save-tabs',
                                    tabs: selectedOpenTabs,
                                })
                            }
                        >
                            <Download size={16} />
                            保存所选标签页
                            {selectedOpenTabs.length > 0 && (
                                <span>{selectedOpenTabs.length}</span>
                            )}
                        </button>
                        <p>
                            <Check size={12} />
                            保存后保留原标签页
                        </p>
                    </div>
                </aside>
            )}
            {fileInput}
            {currentEditor && (
                <EditorDialog
                    key={`${currentEditor.kind}:${editorSpaceId ?? ''}`}
                    editor={currentEditor}
                    workspace={workspace}
                    space={editingSpace}
                    saving={saving}
                    themeDraft={themeDraft}
                    onPreviewTheme={setThemeDraft}
                    onCommit={commit}
                    onReplace={async (value, format) => {
                        try {
                            if (format === 'tabtab') {
                                // 确认导入时读取最新偏好，避免覆盖其他标签页刚修改的设置。
                                await update((current) => ({
                                    ...value,
                                    settings: current.settings,
                                }));
                            } else {
                                await replace(value);
                            }
                            setActiveSpaceId(value.spaces[0]?.id ?? '');
                            setQuery('');
                            notify('备份已导入');
                            return true;
                        } catch (cause) {
                            console.error('[myTab] 写入备份失败', cause);
                            notify('导入保存失败，当前数据已保留');
                            return false;
                        }
                    }}
                    onClose={() => {
                        setThemeDraft(undefined);
                        setEditor(null);
                    }}
                    onSelectSpace={chooseSpace}
                    onExport={exportBackup}
                    onImport={() => importInput.current?.click()}
                />
            )}
            {toast && (
                <div className="toast" role="status">
                    <Check size={17} />
                    <span>{toast}</span>
                    <button
                        className="icon-button"
                        aria-label="关闭提示"
                        onClick={() => setToast('')}
                    >
                        <X size={15} />
                    </button>
                </div>
            )}
            <div className="sr-only" aria-live="polite">
                {saving ? '正在保存' : '已就绪'}
            </div>
        </div>
    );
}
