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
    assert.deepEqual(parseBackup(JSON.stringify(workspace)), workspace);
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
    const restored = parseBackup(JSON.stringify(legacy));
    assert.equal(restored.settings.sidebarCollapsed, false);
    assert.equal(restored.settings.showTabsPanel, true);
    assert.equal(restored.settings.theme, 'dark');
    assert.equal(restored.settings.openInNewTab, false);
    assert.deepEqual(restored.spaces, workspace.spaces);

    restored.settings.sidebarCollapsed = true;
    restored.settings.showTabsPanel = false;
    const imported = parseBackup(JSON.stringify(restored));
    assert.deepEqual(imported, restored);
    assert.equal(imported.spaces[0]?.collections[0]?.bookmarks.length, 4);
});
