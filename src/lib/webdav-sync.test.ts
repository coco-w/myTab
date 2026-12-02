import assert from 'node:assert/strict';
import { after, beforeEach, mock, test } from 'node:test';
import { createInitialWorkspace, type Workspace } from './workspace.ts';

const connection = {
    url: 'https://webdav.example.test/dav/',
    username: '同步账户',
    password: '示例应用密码',
};
const data = new Map<string, unknown>();
const requests: { method: string; headers: Headers }[] = [];
let remote: { text: string; etag: string | null } | undefined;
let revision = 0;
let rejectPut = false;

// 存储模块在加载时识别扩展环境，先注入内存存储再导入。
const previousChrome = Object.getOwnPropertyDescriptor(globalThis, 'chrome');
Object.defineProperty(globalThis, 'chrome', {
    configurable: true,
    value: {
        runtime: { id: 'mytab-test' },
        storage: {
            local: {
                async get(key: string) {
                    return { [key]: structuredClone(data.get(key)) };
                },
                async set(values: Record<string, unknown>) {
                    for (const [key, value] of Object.entries(values)) {
                        data.set(key, structuredClone(value));
                    }
                },
            },
        },
    },
});

const { readWorkspace, replaceWorkspace } = await import('./storage.ts');
const { readWebDavState, runWebDavSync, saveWebDavSettings } =
    await import('./webdav-sync.ts');

mock.method(
    globalThis,
    'fetch',
    async (url: URL | Request | string, init?: RequestInit) => {
        assert.ok(url instanceof URL && init);
        assert.equal(url.href, `${connection.url}mytab.json`);
        const headers = new Headers(init.headers);
        const method = init.method ?? 'GET';
        requests.push({ method, headers });

        if (method === 'GET') {
            if (!remote) return new Response(null, { status: 404 });
            return new Response(remote.text, {
                headers: remote.etag ? { ETag: remote.etag } : {},
            });
        }
        assert.equal(method, 'PUT');
        const precondition = remote
            ? headers.get('If-Match') === remote.etag
            : headers.get('If-None-Match') === '*';
        if (!precondition || rejectPut)
            return new Response(null, { status: 412 });

        assert.ok(typeof init.body === 'string');
        remote = { text: init.body, etag: `"revision-${++revision}"` };
        return new Response(null, { status: 204 });
    },
);

beforeEach(() => {
    data.clear();
    requests.length = 0;
    remote = undefined;
    revision = 0;
    rejectPut = false;
});

after(() => {
    mock.restoreAll();
    if (previousChrome)
        Object.defineProperty(globalThis, 'chrome', previousChrome);
    else Reflect.deleteProperty(globalThis, 'chrome');
});

function workspaceNamed(name: string): Workspace {
    return {
        ...createInitialWorkspace(),
        spaces: [
            {
                id: 'synthetic-space',
                name,
                icon: 'folder',
                accent: 'terra',
                collections: [],
            },
        ],
    };
}

function setRemote(workspace: Workspace): void {
    remote = {
        // 远端 JSON 可采用不同字段顺序和缩进，比较前应规范化。
        text: JSON.stringify(
            { spaces: workspace.spaces, version: 1, format: 'mytab-webdav' },
            null,
            2,
        ),
        etag: `"revision-${++revision}"`,
    };
}

function expectRemoteSpaces(workspace: Workspace): void {
    assert.ok(remote);
    assert.deepEqual(JSON.parse(remote.text), {
        format: 'mytab-webdav',
        version: 1,
        spaces: workspace.spaces,
    });
}

async function currentConflict() {
    const status = (await readWebDavState())?.status;
    assert.ok(status?.kind === 'conflict');
    return status;
}

test('首次同步用条件写创建只含收藏的远端文件，配置保存不发送数据', async () => {
    const local = workspaceNamed('本机收藏');
    local.settings.theme = 'dark';
    await replaceWorkspace(local);
    await saveWebDavSettings(connection, false);
    assert.equal(requests.length, 0);

    await runWebDavSync();
    assert.deepEqual(
        requests.map(({ method }) => method),
        ['GET', 'PUT'],
    );
    assert.equal(requests[1]?.headers.get('If-None-Match'), '*');
    assert.equal(
        requests[1]?.headers.get('Authorization'),
        `Basic ${Buffer.from(`${connection.username}:${connection.password}`).toString('base64')}`,
    );
    expectRemoteSpaces(local);
    assert.equal((await readWebDavState())?.status?.kind, 'synced');
});

test('同步后仅上传本机变更，也可拉取远端变更并保留本机偏好', async () => {
    const local = workspaceNamed('初始收藏');
    local.settings.theme = 'dark';
    local.settings.sidebarCollapsed = true;
    await replaceWorkspace(local);
    await saveWebDavSettings(connection, false);
    await runWebDavSync();
    const initialEtag = remote?.etag;

    local.spaces[0]!.name = '本机更新';
    await replaceWorkspace(local);
    await runWebDavSync();
    assert.equal(requests[3]?.headers.get('If-Match'), initialEtag);
    expectRemoteSpaces(local);

    const other = workspaceNamed('远端更新');
    setRemote(other);
    await runWebDavSync();
    assert.deepEqual(await readWorkspace(), { ...local, spaces: other.spaces });
    assert.equal(requests.at(-1)?.method, 'GET');
    assert.equal((await readWebDavState())?.status?.kind, 'synced');
});

test('首次数据不同和两边变更时提示冲突，过时确认不覆盖任何一边', async () => {
    const local = workspaceNamed('本机收藏');
    const other = workspaceNamed('远端收藏');
    await replaceWorkspace(local);
    setRemote(other);
    await saveWebDavSettings(connection, false);
    await runWebDavSync();
    const first = await currentConflict();
    assert.deepEqual(await readWorkspace(), local);
    assert.deepEqual(
        requests.map(({ method }) => method),
        ['GET'],
    );
    await runWebDavSync({ resolution: { ...first, kind: 'local' } });
    expectRemoteSpaces(local);

    local.spaces[0]!.name = '本机更新';
    await replaceWorkspace(local);
    setRemote(other);
    await runWebDavSync();
    const older = await currentConflict();
    other.spaces[0]!.name = '更新的远端收藏';
    setRemote(other);
    await runWebDavSync({ resolution: { ...older, kind: 'remote' } });
    const newer = await currentConflict();
    assert.notEqual(newer.remoteHash, older.remoteHash);
    assert.deepEqual(await readWorkspace(), local);
    assert.equal(requests.filter(({ method }) => method === 'PUT').length, 1);

    await runWebDavSync({ resolution: { ...newer, kind: 'remote' } });
    assert.deepEqual(await readWorkspace(), { ...local, spaces: other.spaces });
    assert.equal((await readWebDavState())?.status?.kind, 'synced');
});

test('条件写冲突和缺少强 ETag 时不覆盖远端或推进同步基线', async () => {
    const initial = workspaceNamed('初始收藏');
    await replaceWorkspace(initial);
    await saveWebDavSettings(connection, false);
    await runWebDavSync();
    const baseline = (await readWebDavState())?.baseHash;
    assert.ok(baseline);

    await replaceWorkspace(workspaceNamed('本机更新'));
    rejectPut = true;
    await runWebDavSync();
    expectRemoteSpaces(initial);
    assert.equal((await readWebDavState())?.baseHash, baseline);
    assert.equal((await readWebDavState())?.status?.kind, 'error');
    assert.equal(requests.at(-1)?.method, 'PUT');

    rejectPut = false;
    assert.ok(remote);
    for (const etag of [null, 'W/"weak"']) {
        remote.etag = etag;
        await runWebDavSync();
        expectRemoteSpaces(initial);
        assert.equal(requests.at(-1)?.method, 'GET');
        assert.equal((await readWebDavState())?.baseHash, baseline);
        assert.deepEqual((await readWebDavState())?.status, {
            kind: 'error',
            message: '服务器未返回强 ETag，无法安全覆盖远端同步文件。',
        });
    }
});
