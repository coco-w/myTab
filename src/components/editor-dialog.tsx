import { useState, type FormEvent } from 'react';
import {
    Download,
    Moon,
    Monitor,
    Sun,
    Upload,
    Cloud,
    ShieldCheck,
} from 'lucide-react';
import { Dialog } from './dialog.tsx';
import { spaceIcons } from './space-icons.ts';
import {
    accentSchema,
    appendBookmarks,
    defaultSpaceIcon,
    iconUrlSchema,
    moveBookmark,
    normalizeWebsiteUrl,
    spaceIconSchema,
    updateSpace,
    type Accent,
    type BackupFormat,
    type Bookmark,
    type Collection,
    type Space,
    type SpaceIcon,
    type Workspace,
} from '../lib/workspace.ts';
import type { OpenTab } from '../lib/tabs.ts';

export type Editor =
    | { kind: 'space'; value?: Space }
    | { kind: 'collection'; value?: Collection }
    | { kind: 'bookmark'; collectionId: string; value?: Bookmark }
    | { kind: 'save-tabs'; tabs: OpenTab[] }
    | {
          kind: 'delete';
          target: 'space' | 'collection' | 'bookmark';
          id: string;
          name: string;
          collectionId?: string;
      }
    | { kind: 'settings' }
    | { kind: 'import'; value: Workspace; format: BackupFormat };

const accentLabels: Record<Accent, string> = {
    terra: '陶土',
    sage: '鼠尾草',
    blue: '海蓝',
    violet: '丁香',
    gold: '暖黄',
    red: '红色',
    orange: '橙色',
    amber: '琥珀',
    lime: '青柠',
    green: '森林绿',
    teal: '蓝绿',
    cyan: '青蓝',
    indigo: '靛蓝',
    purple: '紫色',
    pink: '粉色',
    slate: '石板灰',
};

interface EditorProps {
    editor: Editor;
    workspace: Workspace;
    space: Space;
    saving: boolean;
    themeDraft: Workspace['settings']['theme'] | undefined;
    onPreviewTheme: (theme: Workspace['settings']['theme']) => void;
    onCommit: (
        transform: (current: Workspace) => Workspace,
    ) => Promise<boolean>;
    onReplace: (value: Workspace, format: BackupFormat) => Promise<boolean>;
    onClose: () => void;
    onSelectSpace: (id: string) => void;
    onExport: () => void;
    onImport: () => void;
    onOpenWebDav: () => void;
}

export function EditorDialog({
    editor,
    workspace,
    space,
    saving,
    themeDraft,
    onPreviewTheme,
    onCommit,
    onReplace,
    onClose,
    onSelectSpace,
    onExport,
    onImport,
    onOpenWebDav,
}: EditorProps) {
    const [name, setName] = useState(() => {
        if (editor.kind === 'bookmark') return editor.value?.title ?? '';
        if (editor.kind === 'space' || editor.kind === 'collection')
            return editor.value?.name ?? '';
        if (editor.kind === 'save-tabs')
            return `暂存 · ${new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(new Date())}`;
        return '';
    });
    const [url, setUrl] = useState(
        editor.kind === 'bookmark' ? (editor.value?.url ?? '') : '',
    );
    const [iconUrl, setIconUrl] = useState(
        editor.kind === 'bookmark' ? (editor.value?.iconUrl ?? '') : '',
    );
    const [accent, setAccent] = useState<Accent>(
        editor.kind === 'space' ? (editor.value?.accent ?? 'terra') : 'terra',
    );
    const [spaceIcon, setSpaceIcon] = useState<SpaceIcon>(
        editor.kind === 'space'
            ? (editor.value?.icon ?? defaultSpaceIcon)
            : defaultSpaceIcon,
    );
    const [collectionId, setCollectionId] = useState(
        editor.kind === 'bookmark' ? editor.collectionId : '',
    );
    const theme = themeDraft ?? workspace.settings.theme;
    const [openInNewTab, setOpenInNewTab] = useState(
        workspace.settings.openInNewTab,
    );
    // 只提交用户在此对话框改过的左栏状态，保留其他标签页的即时切换。
    const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>();
    const [error, setError] = useState('');

    const close = () => {
        if (!saving) onClose();
    };
    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (saving) return;
        setError('');
        if (editor.kind === 'import') {
            if (await onReplace(editor.value, editor.format)) onClose();
            else setError('导入失败，当前数据已保留，请重试。');
            return;
        }
        if (
            (editor.kind === 'space' ||
                editor.kind === 'collection' ||
                editor.kind === 'bookmark' ||
                (editor.kind === 'save-tabs' && !collectionId)) &&
            !name.trim()
        ) {
            setError('名称不能为空或只包含空格。');
            return;
        }
        let bookmarkUrl = '';
        let bookmarkIconUrl: string | undefined;
        if (editor.kind === 'bookmark') {
            try {
                bookmarkUrl = normalizeWebsiteUrl(url);
            } catch {
                setError('请输入有效的 http 或 https 网页地址。');
                return;
            }
            const icon = iconUrlSchema
                .optional()
                .safeParse(iconUrl.trim() || undefined);
            if (!icon.success) {
                setError(
                    '图标地址须为 HTTP、HTTPS 或支持的内嵌图片。留空则使用站点首字母。',
                );
                return;
            }
            bookmarkIconUrl = icon.data;
        }
        const newSpaceId = crypto.randomUUID();
        const success = await onCommit((current) => {
            switch (editor.kind) {
                case 'space':
                    return editor.value
                        ? updateSpace(current, editor.value.id, (item) => ({
                              ...item,
                              name: name.trim(),
                              accent,
                              icon: spaceIcon,
                          }))
                        : {
                              ...current,
                              spaces: [
                                  ...current.spaces,
                                  {
                                      id: newSpaceId,
                                      name: name.trim(),
                                      accent,
                                      icon: spaceIcon,
                                      collections: [],
                                  },
                              ],
                          };
                case 'collection':
                    return updateSpace(current, space.id, (item) => ({
                        ...item,
                        collections: editor.value
                            ? item.collections.map((collection) =>
                                  collection.id === editor.value?.id
                                      ? { ...collection, name: name.trim() }
                                      : collection,
                              )
                            : [
                                  ...item.collections,
                                  {
                                      id: crypto.randomUUID(),
                                      name: name.trim(),
                                      bookmarks: [],
                                  },
                              ],
                    }));
                case 'bookmark':
                    return updateSpace(current, space.id, (item) => {
                        if (
                            !item.collections.some(
                                (collection) => collection.id === collectionId,
                            )
                        )
                            throw new Error('目标分组已删除，请重新选择');
                        if (editor.value) {
                            const bookmarkId = editor.value.id;
                            const edited = {
                                ...item,
                                collections: item.collections.map(
                                    (collection) => ({
                                        ...collection,
                                        bookmarks: collection.bookmarks.map(
                                            (bookmark) =>
                                                bookmark.id === bookmarkId
                                                    ? {
                                                          ...bookmark,
                                                          title: name.trim(),
                                                          url: bookmarkUrl,
                                                          iconUrl:
                                                              bookmarkIconUrl,
                                                      }
                                                    : bookmark,
                                        ),
                                    }),
                                ),
                            };
                            const target = edited.collections.find(
                                (collection) => collection.id === collectionId,
                            );
                            if (
                                target?.bookmarks.some(
                                    (bookmark) =>
                                        bookmark.id !== bookmarkId &&
                                        normalizeWebsiteUrl(bookmark.url) ===
                                            bookmarkUrl,
                                )
                            )
                                throw new Error('目标分组已收藏这个网址');
                            return target?.bookmarks.some(
                                (bookmark) => bookmark.id === bookmarkId,
                            )
                                ? edited
                                : moveBookmark(
                                      edited,
                                      bookmarkId,
                                      collectionId,
                                  );
                        }
                        if (
                            item.collections
                                .find(
                                    (collection) =>
                                        collection.id === collectionId,
                                )
                                ?.bookmarks.some(
                                    (bookmark) =>
                                        normalizeWebsiteUrl(bookmark.url) ===
                                        bookmarkUrl,
                                )
                        )
                            throw new Error('这个分组已收藏这个网址');
                        return {
                            ...item,
                            collections: item.collections.map((collection) =>
                                collection.id === collectionId
                                    ? appendBookmarks(collection, [
                                          {
                                              title: name.trim(),
                                              url: bookmarkUrl,
                                              iconUrl: bookmarkIconUrl,
                                          },
                                      ])
                                    : collection,
                            ),
                        };
                    });
                case 'save-tabs':
                    return updateSpace(current, space.id, (item) => {
                        if (
                            collectionId &&
                            !item.collections.some(
                                (collection) => collection.id === collectionId,
                            )
                        )
                            throw new Error('目标分组已删除，请重新选择');
                        return {
                            ...item,
                            collections: collectionId
                                ? item.collections.map((collection) =>
                                      collection.id === collectionId
                                          ? appendBookmarks(
                                                collection,
                                                editor.tabs,
                                            )
                                          : collection,
                                  )
                                : [
                                      ...item.collections,
                                      appendBookmarks(
                                          {
                                              id: crypto.randomUUID(),
                                              name: name.trim(),
                                              bookmarks: [],
                                          },
                                          editor.tabs,
                                      ),
                                  ],
                        };
                    });
                case 'settings':
                    return {
                        ...current,
                        settings: {
                            ...current.settings,
                            // 未操作主题时保留其他标签页最后保存的设置。
                            theme: themeDraft ?? current.settings.theme,
                            openInNewTab,
                            sidebarCollapsed:
                                sidebarCollapsed ??
                                current.settings.sidebarCollapsed,
                        },
                    };
                case 'delete':
                    if (editor.target === 'space') {
                        if (current.spaces.length === 1)
                            throw new Error('至少保留一个工作空间');
                        return {
                            ...current,
                            spaces: current.spaces.filter(
                                (item) => item.id !== editor.id,
                            ),
                        };
                    }
                    return updateSpace(current, space.id, (item) => ({
                        ...item,
                        collections:
                            editor.target === 'collection'
                                ? item.collections.filter(
                                      (collection) =>
                                          collection.id !== editor.id,
                                  )
                                : item.collections.map((collection) => ({
                                      ...collection,
                                      bookmarks: collection.bookmarks.filter(
                                          (bookmark) =>
                                              bookmark.id !== editor.id,
                                      ),
                                  })),
                    }));
            }
        });
        if (success) {
            if (editor.kind === 'space' && !editor.value)
                onSelectSpace(newSpaceId);
            onClose();
        } else setError('保存失败，填写内容已保留。请检查提示后重试。');
    };

    const title =
        editor.kind === 'space'
            ? `${editor.value ? '编辑' : '创建'}工作空间`
            : editor.kind === 'collection'
              ? `${editor.value ? '重命名' : '新建'}分组`
              : editor.kind === 'bookmark'
                ? `${editor.value ? '编辑' : '添加'}链接`
                : editor.kind === 'save-tabs'
                  ? `保存 ${editor.tabs.length} 个标签页`
                  : editor.kind === 'delete'
                    ? '确认删除'
                    : editor.kind === 'import'
                      ? '导入备份'
                      : '偏好设置';
    const description =
        editor.kind === 'save-tabs'
            ? '相同网址会自动去重，原标签页将保留。'
            : undefined;

    return (
        <Dialog title={title} description={description} onClose={close}>
            <form
                onSubmit={(event) => {
                    void submit(event);
                }}
            >
                <fieldset disabled={saving} className="editor-fields">
                    {(editor.kind === 'space' ||
                        editor.kind === 'collection' ||
                        editor.kind === 'bookmark' ||
                        (editor.kind === 'save-tabs' && !collectionId)) && (
                        <label className="field-label">
                            {editor.kind === 'bookmark'
                                ? '网页标题'
                                : editor.kind === 'space'
                                  ? '空间名称'
                                  : '分组名称'}
                            <input
                                autoFocus
                                required
                                maxLength={200}
                                value={name}
                                onChange={(event) =>
                                    setName(event.target.value)
                                }
                                placeholder={
                                    editor.kind === 'space'
                                        ? '例如：我的下一个计划'
                                        : '取一个好记的名字'
                                }
                            />
                        </label>
                    )}
                    {editor.kind === 'space' && (
                        <>
                            <div className="field-label">
                                空间颜色
                                <div
                                    className="color-options"
                                    role="radiogroup"
                                    aria-label="空间颜色"
                                >
                                    {accentSchema.options.map((value) => (
                                        <label
                                            className="color-option"
                                            data-accent={value}
                                            key={value}
                                            title={accentLabels[value]}
                                        >
                                            <input
                                                className="sr-only"
                                                type="radio"
                                                name="space-color"
                                                aria-label={accentLabels[value]}
                                                checked={accent === value}
                                                onChange={() =>
                                                    setAccent(value)
                                                }
                                            />
                                            <span />
                                        </label>
                                    ))}
                                </div>
                            </div>
                            <div className="field-label">
                                空间图标
                                <div
                                    className="space-icon-options"
                                    data-accent={accent}
                                    role="radiogroup"
                                    aria-label="空间图标"
                                >
                                    {spaceIconSchema.options.map((value) => {
                                        const { Icon, label } =
                                            spaceIcons[value];
                                        return (
                                            <label
                                                className="space-icon-option"
                                                key={value}
                                                title={label}
                                            >
                                                <input
                                                    className="sr-only"
                                                    type="radio"
                                                    name="space-icon"
                                                    aria-label={label}
                                                    checked={
                                                        spaceIcon === value
                                                    }
                                                    onChange={() =>
                                                        setSpaceIcon(value)
                                                    }
                                                />
                                                <Icon
                                                    size={18}
                                                    aria-hidden="true"
                                                />
                                            </label>
                                        );
                                    })}
                                </div>
                            </div>
                        </>
                    )}
                    {editor.kind === 'bookmark' && (
                        <>
                            <label className="field-label">
                                网页地址
                                <input
                                    required
                                    inputMode="url"
                                    value={url}
                                    onChange={(event) =>
                                        setUrl(event.target.value)
                                    }
                                    placeholder="https://example.com"
                                />
                            </label>
                            <label className="field-label">
                                图标地址（可选）
                                <input
                                    inputMode="url"
                                    spellCheck={false}
                                    value={iconUrl}
                                    onChange={(event) =>
                                        setIconUrl(event.target.value)
                                    }
                                    placeholder="https://example.com/favicon.ico"
                                />
                            </label>
                        </>
                    )}
                    {(editor.kind === 'bookmark' ||
                        editor.kind === 'save-tabs') && (
                        <label className="field-label">
                            保存到分组
                            <select
                                value={collectionId}
                                onChange={(event) =>
                                    setCollectionId(event.target.value)
                                }
                            >
                                {editor.kind === 'save-tabs' && (
                                    <option value="">＋ 新建一个分组</option>
                                )}
                                {space.collections.map((collection) => (
                                    <option
                                        key={collection.id}
                                        value={collection.id}
                                    >
                                        {collection.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    {editor.kind === 'delete' && (
                        <p className="confirm-copy">
                            确定删除「{editor.name}」吗？
                            {editor.target === 'space'
                                ? '空间内的分组和链接也会删除。'
                                : editor.target === 'collection'
                                  ? '分组内的链接也会删除。'
                                  : ''}
                            此操作无法撤销。
                        </p>
                    )}
                    {editor.kind === 'import' && (
                        <div className="confirm-copy">
                            <p>
                                {editor.format === 'tabtab'
                                    ? 'TabTab'
                                    : 'myTab'}{' '}
                                备份中有{' '}
                                <strong>{editor.value.spaces.length}</strong>{' '}
                                个空间、
                                <strong>
                                    {
                                        editor.value.spaces.flatMap((item) =>
                                            item.collections.flatMap(
                                                (collection) =>
                                                    collection.bookmarks,
                                            ),
                                        ).length
                                    }
                                </strong>{' '}
                                个链接。
                            </p>
                            <p>
                                {editor.format === 'tabtab'
                                    ? '导入将替换当前全部空间，并保留 myTab 偏好设置。'
                                    : '导入将替换当前全部空间和偏好设置。'}{' '}
                                建议先导出当前备份。
                            </p>
                            <button
                                type="button"
                                className="button secondary"
                                onClick={onExport}
                            >
                                <Download size={16} />
                                导出当前备份
                            </button>
                        </div>
                    )}
                    {editor.kind === 'settings' && (
                        <>
                            <div className="field-label">
                                外观主题
                                <div className="theme-options">
                                    {(
                                        [
                                            {
                                                value: 'light',
                                                label: '浅色',
                                                icon: Sun,
                                            },
                                            {
                                                value: 'dark',
                                                label: '深色',
                                                icon: Moon,
                                            },
                                            {
                                                value: 'system',
                                                label: '跟随系统',
                                                icon: Monitor,
                                            },
                                        ] as const
                                    ).map(({ value, label, icon: Icon }) => (
                                        <button
                                            type="button"
                                            key={value}
                                            className={
                                                theme === value
                                                    ? 'selected'
                                                    : ''
                                            }
                                            aria-pressed={theme === value}
                                            onClick={() =>
                                                onPreviewTheme(value)
                                            }
                                        >
                                            <Icon size={20} />
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <label className="toggle-field">
                                <span>
                                    <strong>在新标签页中打开链接</strong>
                                    <small>保留工作台，随时回来继续整理</small>
                                </span>
                                <input
                                    type="checkbox"
                                    checked={openInNewTab}
                                    onChange={(event) =>
                                        setOpenInNewTab(event.target.checked)
                                    }
                                />
                            </label>
                            <label className="toggle-field">
                                <strong>工作空间栏仅显示图标</strong>
                                <input
                                    type="checkbox"
                                    checked={
                                        sidebarCollapsed ??
                                        workspace.settings.sidebarCollapsed
                                    }
                                    onChange={(event) =>
                                        setSidebarCollapsed(
                                            event.target.checked,
                                        )
                                    }
                                />
                            </label>
                            <div className="settings-backup">
                                <h3>数据备份</h3>
                                <p>支持导入 myTab 和 TabTab 的 JSON 备份。</p>
                                <div className="flex flex-wrap gap-2">
                                    <button
                                        type="button"
                                        className="button secondary"
                                        onClick={onExport}
                                    >
                                        <Download size={16} />
                                        导出备份
                                    </button>
                                    <button
                                        type="button"
                                        className="button secondary"
                                        onClick={onImport}
                                    >
                                        <Upload size={16} />
                                        导入备份
                                    </button>
                                    <button
                                        type="button"
                                        className="button secondary"
                                        onClick={onOpenWebDav}
                                    >
                                        <Cloud size={16} />
                                        WebDAV 同步
                                    </button>
                                </div>
                            </div>
                            <p className="privacy-note">
                                <ShieldCheck size={17} />
                                本地保存，无需账号 · myTab 0.1.0
                            </p>
                        </>
                    )}
                    {error && (
                        <p className="form-error" role="alert">
                            {error}
                        </p>
                    )}
                    <div className="modal-actions">
                        <button
                            type="button"
                            className="button secondary"
                            onClick={close}
                        >
                            取消
                        </button>
                        <button
                            type="submit"
                            className={`button ${editor.kind === 'delete' ? 'danger' : 'primary'}`}
                        >
                            {saving
                                ? '保存中…'
                                : editor.kind === 'delete'
                                  ? '删除'
                                  : editor.kind === 'import'
                                    ? '确认替换并导入'
                                    : '保存'}
                        </button>
                    </div>
                </fieldset>
            </form>
        </Dialog>
    );
}
