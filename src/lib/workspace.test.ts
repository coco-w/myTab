import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    appendBookmarks,
    createInitialWorkspace,
    moveBookmark,
    normalizeWebsiteUrl,
    parseBackup,
    reorderCollection,
    updateSpace,
} from './workspace.ts';

test('备份可以往返导入，并拒绝版本、重复标识及危险链接', () => {
    const workspace = createInitialWorkspace();
    assert.deepEqual(parseBackup(JSON.stringify(workspace)), {
        format: 'mytab',
        workspace,
    });
    assert.throws(() => parseBackup('{'));
    assert.throws(() =>
        parseBackup(JSON.stringify({ ...workspace, version: 2 })),
    );
    assert.throws(() =>
        parseBackup(JSON.stringify({ ...workspace, spaces: [] })),
    );
    const duplicated = structuredClone(workspace);
    duplicated.spaces.push(structuredClone(duplicated.spaces[0]!));
    assert.throws(() => parseBackup(JSON.stringify(duplicated)));
    for (const url of [
        'javascript:alert(1)',
        'data:text/html,hello',
        'file:///etc/passwd',
    ]) {
        const unsafe = structuredClone(workspace);
        unsafe.spaces[0]!.collections[0]!.bookmarks[0]!.url = url;
        assert.throws(() => parseBackup(JSON.stringify(unsafe)));
        assert.throws(() => normalizeWebsiteUrl(url));
    }
    assert.equal(normalizeWebsiteUrl(' example.com '), 'https://example.com/');
});

test('批量保存去重规范化网址，同时保留不同查询和锚点', () => {
    const collection = {
        id: 'target',
        name: '收藏',
        bookmarks: [
            { id: 'existing', title: '原页面', url: 'https://example.com/' },
        ],
    };
    const saved = appendBookmarks(collection, [
        { title: '重复', url: 'https://example.com' },
        { title: '查询页', url: 'https://example.com/?page=2' },
        { title: '同批重复', url: 'https://example.com/?page=2' },
        { title: '段落', url: 'https://example.com/#section' },
    ]);
    assert.equal(saved.bookmarks.length, 3);
    assert.equal(saved.bookmarks[0]?.title, '原页面');
    assert.equal(
        new Set(saved.bookmarks.map((bookmark) => bookmark.id)).size,
        3,
    );
    assert.equal(collection.bookmarks.length, 1);
    const longTitle = appendBookmarks(collection, [
        { title: '长'.repeat(300), url: 'https://example.com/long' },
    ]);
    assert.equal(longTitle.bookmarks.at(-1)?.title.length, 200);
    assert.doesNotThrow(() =>
        parseBackup(
            JSON.stringify({
                ...createInitialWorkspace(),
                spaces: [
                    {
                        id: 'space',
                        name: '收藏',
                        accent: 'terra',
                        collections: [longTitle],
                    },
                ],
            }),
        ),
    );
});

test('保存标签页图标时只补齐缺少的图标，不重复添加或覆盖已有收藏', () => {
    const browserIcon = 'https://example.com/favicon.ico';
    const customIcon = 'https://example.com/custom-icon.png';
    const embeddedIcon = 'data:image/png;base64,iVBORw0KGgo=';
    const withoutIcon = {
        id: 'existing',
        title: '原有标题',
        url: 'https://example.com/',
    };
    const withCustomIcon = {
        id: 'custom',
        title: '自定义标题',
        url: 'https://example.com/custom',
        iconUrl: customIcon,
    };
    const collection = {
        id: 'target',
        name: '收藏',
        bookmarks: [withoutIcon, withCustomIcon],
    };

    const saved = appendBookmarks(collection, [
        {
            title: '浏览器标题',
            url: 'https://example.com',
            iconUrl: browserIcon,
        },
        { title: '标签页标题', url: withCustomIcon.url, iconUrl: browserIcon },
        {
            title: '新页面',
            url: 'https://example.com/new',
            iconUrl: embeddedIcon,
        },
        {
            title: '重复页面',
            url: 'https://example.com/new',
            iconUrl: browserIcon,
        },
    ]);

    assert.equal(saved.bookmarks.length, 3);
    assert.deepEqual(saved.bookmarks[0], {
        ...withoutIcon,
        iconUrl: browserIcon,
    });
    assert.deepEqual(saved.bookmarks[1], withCustomIcon);
    assert.equal(saved.bookmarks[2]?.title, '新页面');
    assert.equal(saved.bookmarks[2]?.iconUrl, embeddedIcon);
    assert.deepEqual(collection.bookmarks, [withoutIcon, withCustomIcon]);
    assert.equal('iconUrl' in withoutIcon, false);
});

test('跨分组移动只转移指定链接，目标消失或重复时保留原链接', () => {
    const space = createInitialWorkspace().spaces[0]!;
    const moved = moveBookmark(space, 'github', 'reading', 'dribbble');
    assert.deepEqual(
        moved.collections[0]?.bookmarks.map((item) => item.id),
        ['notion', 'figma', 'linear'],
    );
    assert.deepEqual(
        moved.collections[1]?.bookmarks.map((item) => item.id),
        ['sspai', 'github', 'dribbble', 'are-na'],
    );
    assert.equal(moved.collections[2], space.collections[2]);
    assert.equal(space.collections[0]?.bookmarks.length, 4);
    assert.equal(moveBookmark(space, 'github', 'deleted-target'), space);
    const duplicate = structuredClone(space);
    duplicate.collections[1]!.bookmarks.push({
        id: 'another-github',
        title: '重复网址',
        url: 'https://github.com',
    });
    assert.equal(moveBookmark(duplicate, 'github', 'reading'), duplicate);
});

test('分组内拖拽保留唯一标识，分组重排保留收藏内容', () => {
    const space = createInitialWorkspace().spaces[0]!;
    assert.deepEqual(
        moveBookmark(
            space,
            'linear',
            'tools',
            'github',
        ).collections[0]?.bookmarks.map((item) => item.id),
        ['linear', 'github', 'notion', 'figma'],
    );
    const reordered = reorderCollection(space, 'development', 'tools');
    assert.deepEqual(
        reordered.collections.map((collection) => collection.id),
        ['development', 'tools', 'reading'],
    );
    assert.equal(reordered.collections[0], space.collections[2]);
    assert.equal(reorderCollection(space, 'tools', 'deleted'), space);
});

test('对最新工作台修改一个空间时，保留其他空间和偏好设置', () => {
    const latest = createInitialWorkspace();
    latest.spaces[1]!.name = '另一个页面刚修改的名称';
    const next = updateSpace(latest, 'daily', (space) => ({
        ...space,
        name: '新的工作空间',
    }));
    assert.equal(next.spaces[0]?.name, '新的工作空间');
    assert.equal(next.spaces[1], latest.spaces[1]);
    assert.equal(next.settings, latest.settings);
    assert.equal(latest.spaces[0]?.name, '日常工作');
    assert.throws(
        () => updateSpace(latest, 'deleted', (space) => space),
        /工作空间已被其他页面删除/,
    );
});

test('旧备份补齐布局选项，已保存的左右栏状态可往返导入', () => {
    const workspace = createInitialWorkspace();
    const legacy = {
        ...workspace,
        settings: { theme: 'dark', openInNewTab: false },
    };
    const { workspace: restored } = parseBackup(JSON.stringify(legacy));
    assert.equal(restored.settings.sidebarCollapsed, false);
    assert.equal(restored.settings.showTabsPanel, true);
    assert.equal(restored.settings.theme, 'dark');
    assert.equal(restored.settings.openInNewTab, false);
    assert.deepEqual(restored.spaces, workspace.spaces);

    restored.settings.sidebarCollapsed = true;
    restored.settings.showTabsPanel = false;
    const { workspace: imported } = parseBackup(JSON.stringify(restored));
    assert.deepEqual(imported, restored);
    assert.equal(imported.spaces[0]?.collections[0]?.bookmarks.length, 4);
});

test('旧备份的空间使用默认图标，新图标和配色可随备份恢复', () => {
    const workspace = createInitialWorkspace();
    const { id, name, accent, collections } = workspace.spaces[0]!;
    const legacy = {
        ...workspace,
        spaces: [{ id, name, accent, collections }],
    };

    const { workspace: restored } = parseBackup(JSON.stringify(legacy));
    assert.deepEqual(restored.spaces[0], {
        ...legacy.spaces[0],
        icon: 'folder',
    });

    const customized = updateSpace(restored, id, (space) => ({
        ...space,
        icon: 'rocket',
        accent: 'pink',
    }));
    assert.deepEqual(
        parseBackup(JSON.stringify(customized)).workspace,
        customized,
    );
});

test('TabTab 导入保留空间、分组、重复链接和可用图标，重新导出后图标仍保留', () => {
    const embeddedIcon = 'data:image/png;base64,iVBORw0KGgo=';
    const remoteIcon = 'https://example.com/favicon.ico';
    const icons = [
        remoteIcon,
        embeddedIcon,
        'img/IDR_DEFAULT_FAVICON@2x.png',
        'javascript:alert(1)',
        '',
        'data:text/html;base64,eA==',
        null,
    ];
    const tabs = icons.map((favIconUrl, index) => ({
        id: '重复的源标识',
        kind: 'record',
        title: `链接 ${index + 1}`,
        url: 'https://example.com/',
        favIconUrl,
    }));
    const backup = {
        version: 1776494385511,
        space_list: [
            { id: 'two', name: '第一个空间' },
            { id: 'one', name: '第二个空间' },
        ],
        spaces: {
            one: { groups: [] },
            two: {
                groups: [
                    { name: '空分组', tabs: [] },
                    { name: '有链接的分组', tabs },
                ],
            },
        },
    };
    const { format, workspace } = parseBackup(JSON.stringify(backup));
    assert.equal(format, 'tabtab');
    assert.deepEqual(
        workspace.spaces.map(({ name }) => name),
        ['第一个空间', '第二个空间'],
    );
    assert.deepEqual(
        workspace.spaces.map(({ icon }) => icon),
        ['folder', 'folder'],
    );
    const groups = workspace.spaces[0]!.collections;
    assert.deepEqual(
        groups.map(({ name }) => name),
        ['空分组', '有链接的分组'],
    );
    const links = groups[1]!.bookmarks;
    assert.deepEqual(
        links.map(({ title, url }) => ({ title, url })),
        tabs.map(({ title, url }) => ({ title, url })),
    );
    assert.deepEqual(
        links.map(({ iconUrl }) => iconUrl),
        [
            remoteIcon,
            embeddedIcon,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
        ],
    );
    assert.equal(new Set(links.map(({ id }) => id)).size, tabs.length);
    assert.deepEqual(
        parseBackup(JSON.stringify(workspace)).workspace,
        workspace,
    );
    assert.throws(
        () =>
            parseBackup(
                JSON.stringify({
                    ...backup,
                    spaces: {
                        ...backup.spaces,
                        one: undefined,
                        other: { groups: [] },
                    },
                }),
            ),
        /缺少空间数据/,
    );
    tabs[0]!.url = 'javascript:alert(1)';
    assert.throws(() => parseBackup(JSON.stringify(backup)));
});
