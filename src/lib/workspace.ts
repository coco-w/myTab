import { z } from 'zod';

// 存储和备份使用同一份结构校验，拒绝脚本链接和重复标识导致的数据串改。
const nameSchema = z.string().trim().min(1, '名称不能为空').max(200);
export const accentSchema = z.enum([
    'terra',
    'sage',
    'blue',
    'violet',
    'gold',
    'red',
    'orange',
    'amber',
    'lime',
    'green',
    'teal',
    'cyan',
    'indigo',
    'purple',
    'pink',
    'slate',
]);
export const defaultSpaceIcon = 'folder';
export const spaceIconSchema = z.enum([
    defaultSpaceIcon,
    'briefcase',
    'book-open',
    'lightbulb',
    'house',
    'graduation-cap',
    'code',
    'globe',
    'rocket',
    'star',
    'heart',
    'palette',
    'pen-tool',
    'notebook',
    'camera',
    'music',
    'gamepad-2',
    'plane',
    'shopping-bag',
    'coffee',
    'calendar',
    'target',
    'terminal',
    'layers',
]);
const websiteUrlSchema = z.url({ protocol: /^https?$/ });
export const iconUrlSchema = z
    .string()
    .trim()
    .pipe(
        z.union([
            websiteUrlSchema,
            z
                .string()
                .regex(
                    /^data:image\/(?:png|jpeg|gif|webp|avif|bmp|svg\+xml|x-icon|vnd\.microsoft\.icon);base64,[a-z0-9+/]+={0,2}$/i,
                ),
            // 有些页面用内嵌 SVG 做 favicon，图标始终在 img 中显示。
            z
                .string()
                .regex(
                    /^data:image\/svg\+xml(?:;charset=utf-8|;utf8)?,[\s\S]+$/i,
                ),
        ]),
    );
const bookmarkSchema = z.object({
    id: z.string().min(1),
    title: nameSchema,
    url: websiteUrlSchema,
    iconUrl: iconUrlSchema.optional(),
});
const collectionSchema = z.object({
    id: z.string().min(1),
    name: nameSchema,
    bookmarks: z.array(bookmarkSchema),
});
const spaceSchema = z.object({
    id: z.string().min(1),
    name: nameSchema,
    accent: accentSchema,
    // 旧工作空间缺少图标，读取或导入时使用文件夹图标。
    icon: spaceIconSchema.default(defaultSpaceIcon),
    collections: z.array(collectionSchema),
});
export const workspaceSchema = z
    .object({
        version: z.literal(1),
        spaces: z.array(spaceSchema).min(1, '至少保留一个工作空间'),
        settings: z.object({
            theme: z.enum(['system', 'light', 'dark']),
            openInNewTab: z.boolean(),
            // 旧数据没有布局选项，读取时补齐即可保留已有收藏。
            sidebarCollapsed: z.boolean().default(false),
            showTabsPanel: z.boolean().default(true),
        }),
    })
    .superRefine((workspace, context) => {
        const ids = new Set<string>();
        for (const space of workspace.spaces) {
            for (const entity of [
                space,
                ...space.collections.flatMap((collection) => [
                    collection,
                    ...collection.bookmarks,
                ]),
            ]) {
                if (ids.has(entity.id)) {
                    context.addIssue({
                        code: 'custom',
                        message: '备份包含重复标识',
                    });
                }
                ids.add(entity.id);
            }
        }
    });

export type Workspace = z.infer<typeof workspaceSchema>;
export type Space = Workspace['spaces'][number];
export type Collection = Space['collections'][number];
export type Bookmark = Collection['bookmarks'][number];
export type Accent = z.infer<typeof accentSchema>;
export type SpaceIcon = z.infer<typeof spaceIconSchema>;
export type BackupFormat = 'mytab' | 'tabtab';

const defaultSettings: Workspace['settings'] = {
    theme: 'system',
    openInNewTab: true,
    sidebarCollapsed: false,
    showTabsPanel: true,
};

const tabTabBackupSchema = z.object({
    // TabTab 的 version 是备份时间戳，和 myTab 的结构版本独立。
    version: z.number().int().positive(),
    space_list: z
        .array(z.object({ id: z.string().min(1), name: z.string() }))
        .min(1),
    spaces: z.record(
        z.string(),
        z.object({
            groups: z.array(
                z.object({
                    name: z.string(),
                    tabs: z.array(
                        z.object({
                            title: z.string(),
                            url: websiteUrlSchema,
                            favIconUrl: z.unknown(),
                        }),
                    ),
                }),
            ),
        }),
    ),
});

export function createInitialWorkspace(): Workspace {
    return {
        version: 1,
        settings: { ...defaultSettings },
        spaces: [
            {
                id: 'daily',
                name: '日常工作',
                accent: 'terra',
                icon: 'briefcase',
                collections: [
                    {
                        id: 'tools',
                        name: '常用工具',
                        bookmarks: [
                            {
                                id: 'github',
                                title: 'GitHub',
                                url: 'https://github.com/',
                            },
                            {
                                id: 'notion',
                                title: 'Notion',
                                url: 'https://www.notion.so/',
                            },
                            {
                                id: 'figma',
                                title: 'Figma',
                                url: 'https://www.figma.com/',
                            },
                            {
                                id: 'linear',
                                title: 'Linear',
                                url: 'https://linear.app/',
                            },
                        ],
                    },
                    {
                        id: 'reading',
                        name: '阅读与灵感',
                        bookmarks: [
                            {
                                id: 'sspai',
                                title: '少数派',
                                url: 'https://sspai.com/',
                            },
                            {
                                id: 'dribbble',
                                title: 'Dribbble',
                                url: 'https://dribbble.com/',
                            },
                            {
                                id: 'are-na',
                                title: 'Are.na',
                                url: 'https://www.are.na/',
                            },
                        ],
                    },
                    {
                        id: 'development',
                        name: '开发手册',
                        bookmarks: [
                            {
                                id: 'mdn',
                                title: 'MDN Web Docs',
                                url: 'https://developer.mozilla.org/zh-CN/',
                            },
                            {
                                id: 'react',
                                title: 'React 文档',
                                url: 'https://zh-hans.react.dev/',
                            },
                            {
                                id: 'typescript',
                                title: 'TypeScript',
                                url: 'https://www.typescriptlang.org/',
                            },
                        ],
                    },
                ],
            },
            {
                id: 'learning',
                name: '学习探索',
                accent: 'sage',
                icon: 'book-open',
                collections: [],
            },
            {
                id: 'inspiration',
                name: '灵感收藏',
                accent: 'violet',
                icon: 'lightbulb',
                collections: [],
            },
        ],
    };
}

export function normalizeWebsiteUrl(value: string): string {
    const trimmed = value.trim();
    // 仅给没有协议的域名补全 HTTPS，明确提供的危险协议必须直接拒绝。
    const url = new URL(
        /^[a-z][a-z\d+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`,
    );
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error('仅支持 http 或 https 网页链接');
    }
    return url.href;
}

export function parseBackup(text: string): {
    format: BackupFormat;
    workspace: Workspace;
} {
    const data: unknown = JSON.parse(text);
    if (typeof data !== 'object' || data === null || !('space_list' in data)) {
        return { format: 'mytab', workspace: workspaceSchema.parse(data) };
    }

    const backup = tabTabBackupSchema.parse(data);
    const spaceIds = new Set(backup.space_list.map(({ id }) => id));
    if (
        spaceIds.size !== backup.space_list.length ||
        Object.keys(backup.spaces).length !== spaceIds.size
    ) {
        throw new Error('TabTab 备份的空间列表与空间数据不一致');
    }

    const workspace = workspaceSchema.parse({
        version: 1,
        settings: defaultSettings,
        // 按 space_list 的顺序恢复空间，并为各层条目生成独立标识，保留重复网址。
        spaces: backup.space_list.map(({ id, name }) => {
            const space = backup.spaces[id];
            if (!Object.hasOwn(backup.spaces, id) || !space)
                throw new Error('TabTab 备份缺少空间数据');
            return {
                id: crypto.randomUUID(),
                name: name.trim().slice(0, 200) || '未命名空间',
                accent: 'terra',
                // TabTab 备份中的分组顺序与显示顺序相反，链接仍按分组内原序恢复。
                collections: space.groups.toReversed().map((group) => ({
                    id: crypto.randomUUID(),
                    name: group.name.trim().slice(0, 200) || '未命名分组',
                    bookmarks: group.tabs.map((tab) => {
                        // TabTab 自带的相对路径和失效协议交给默认字母图标。
                        const icon = iconUrlSchema.safeParse(tab.favIconUrl);
                        return {
                            id: crypto.randomUUID(),
                            title:
                                tab.title.trim().slice(0, 200) ||
                                new URL(tab.url).hostname,
                            url: tab.url,
                            ...(icon.success ? { iconUrl: icon.data } : {}),
                        };
                    }),
                })),
            };
        }),
    });
    return { format: 'tabtab', workspace };
}

// 保存时以完整网址去重，保留查询参数和锚点，避免把不同页面错误合并。
export function appendBookmarks(
    collection: Collection,
    inputs: Pick<Bookmark, 'title' | 'url' | 'iconUrl'>[],
): Collection {
    const bookmarks = [...collection.bookmarks];
    const indexByUrl = new Map(
        bookmarks.map((bookmark, index) => [
            normalizeWebsiteUrl(bookmark.url),
            index,
        ]),
    );
    for (const input of inputs) {
        const url = normalizeWebsiteUrl(input.url);
        const index = indexByUrl.get(url);
        if (index !== undefined) {
            const existing = bookmarks[index];
            // 再次保存可给旧收藏补图标，已有图标可能是用户自定义的。
            if (existing && !existing.iconUrl && input.iconUrl) {
                bookmarks[index] = { ...existing, iconUrl: input.iconUrl };
            }
            continue;
        }
        indexByUrl.set(url, bookmarks.length);
        bookmarks.push({
            id: crypto.randomUUID(),
            // 网页标题长度不受浏览器限制，截断到编辑框上限，避免整批保存失败。
            title: input.title.trim().slice(0, 200) || new URL(url).hostname,
            url,
            ...(input.iconUrl ? { iconUrl: input.iconUrl } : {}),
        });
    }
    return { ...collection, bookmarks };
}

// 跨分组移动必须先确认目标仍存在；目标被其他页面删除时保留原链接。
export function moveBookmark(
    space: Space,
    bookmarkId: string,
    targetCollectionId: string,
    beforeId?: string,
): Space {
    const source = space.collections.find((collection) =>
        collection.bookmarks.some((bookmark) => bookmark.id === bookmarkId),
    );
    const target = space.collections.find(
        (collection) => collection.id === targetCollectionId,
    );
    const bookmark = source?.bookmarks.find((item) => item.id === bookmarkId);
    if (!bookmark || !target || bookmarkId === beforeId) return space;
    // 同一网址允许出现在不同分组，但移动不能在目标分组中制造重复。
    if (
        source?.id !== target.id &&
        target.bookmarks.some(
            (item) =>
                normalizeWebsiteUrl(item.url) ===
                normalizeWebsiteUrl(bookmark.url),
        )
    )
        return space;
    return {
        ...space,
        collections: space.collections.map((collection) => {
            const bookmarks = collection.bookmarks.filter(
                (item) => item.id !== bookmarkId,
            );
            if (collection.id === targetCollectionId) {
                const index = beforeId
                    ? bookmarks.findIndex((item) => item.id === beforeId)
                    : -1;
                bookmarks.splice(
                    index < 0 ? bookmarks.length : index,
                    0,
                    bookmark,
                );
            }
            return collection.id === source?.id ||
                collection.id === targetCollectionId
                ? { ...collection, bookmarks }
                : collection;
        }),
    };
}

export function reorderCollection(
    space: Space,
    collectionId: string,
    beforeId: string,
): Space {
    const source = space.collections.find(
        (collection) => collection.id === collectionId,
    );
    if (
        !source ||
        collectionId === beforeId ||
        !space.collections.some((collection) => collection.id === beforeId)
    )
        return space;
    const collections = space.collections.filter(
        (collection) => collection.id !== collectionId,
    );
    collections.splice(
        collections.findIndex((collection) => collection.id === beforeId),
        0,
        source,
    );
    return { ...space, collections };
}

export function updateSpace(
    workspace: Workspace,
    spaceId: string,
    transform: (space: Space) => Space,
): Workspace {
    if (!workspace.spaces.some((space) => space.id === spaceId))
        throw new Error('工作空间已被其他页面删除，请重新选择');
    return {
        ...workspace,
        spaces: workspace.spaces.map((space) =>
            space.id === spaceId ? transform(space) : space,
        ),
    };
}
