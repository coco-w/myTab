import { z } from 'zod';
import { changeWorkspace, isExtension, readWorkspace } from './storage.ts';
import {
    readWebDavFile,
    writeWebDavFile,
    type WebDavConnection,
} from './webdav-client.ts';
import { workspaceSchema, type Workspace } from './workspace.ts';

// 同步配置和凭据不进入工作台、导出备份或远端文件。
export const webDavStorageKey = 'mytab.webdav.v1';

const webDavStatusSchema = z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('synced') }),
    z.object({
        kind: z.literal('conflict'),
        localHash: z.string(),
        remoteHash: z.string(),
    }),
    z.object({ kind: z.literal('error'), message: z.string() }),
]);
export type WebDavStatus = z.infer<typeof webDavStatusSchema>;

const webDavStateSchema = z.object({
    connection: z.object({
        url: z.string(),
        username: z.string(),
        password: z.string(),
    }),
    automatic: z.boolean(),
    lastSyncedAt: z.number().optional(),
    baseHash: z.string().optional(),
    status: webDavStatusSchema.optional(),
});
export type WebDavState = z.infer<typeof webDavStateSchema>;

interface SyncOptions {
    automatic?: boolean;
    resolution?: {
        kind: 'local' | 'remote';
        localHash: string;
        remoteHash: string;
    };
}

const webDavFileSchema = z.object({
    format: z.literal('mytab-webdav'),
    version: z.literal(1),
    spaces: z.unknown(),
});

export async function readWebDavState(): Promise<WebDavState | undefined> {
    if (!isExtension) return undefined;
    const value: unknown = (await chrome.storage.local.get(webDavStorageKey))[
        webDavStorageKey
    ];
    return webDavStateSchema.safeParse(value).data;
}

async function writeState(state: WebDavState): Promise<void> {
    await chrome.storage.local.set({ [webDavStorageKey]: state });
}

export async function saveWebDavSettings(
    connection: WebDavConnection,
    automatic: boolean,
): Promise<void> {
    if (!isExtension) throw new Error('请在浏览器扩展中配置 WebDAV。');
    await navigator.locks.request(webDavStorageKey, async () => {
        const previous = await readWebDavState();
        if (
            previous &&
            previous.connection.url === connection.url &&
            previous.connection.username === connection.username
        ) {
            await writeState({
                ...previous,
                connection,
                automatic,
                status:
                    previous.connection.password !== connection.password &&
                    previous.status?.kind === 'error'
                        ? undefined
                        : previous.status,
            });
        } else {
            // 换目录或账户后，曾同步过的快照不能用来判断新位置上的改动。
            await writeState({ connection, automatic });
        }
    });
}

export async function clearWebDavSettings(): Promise<void> {
    if (!isExtension) return;
    await navigator.locks.request(webDavStorageKey, () =>
        chrome.storage.local.remove(webDavStorageKey),
    );
}

export function subscribeWebDavState(listener: () => void): () => void {
    if (!isExtension) return () => {};
    const onChange = (
        changes: Record<string, chrome.storage.StorageChange>,
        area: string,
    ) => {
        if (area === 'local' && webDavStorageKey in changes) listener();
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
}

function serializeSpaces(spaces: Workspace['spaces']): string {
    return JSON.stringify({ format: 'mytab-webdav', version: 1, spaces });
}

function parseRemoteSpaces(
    text: string,
    settings: Workspace['settings'],
): Workspace['spaces'] {
    try {
        const { version, spaces } = webDavFileSchema.parse(JSON.parse(text));
        // 本地和远端采用同一套校验和字段顺序，包括默认值及重复标识检查。
        return workspaceSchema.parse({ version, spaces, settings }).spaces;
    } catch {
        throw new Error('远端文件不是有效的 myTab WebDAV 同步数据。');
    }
}

async function hashSnapshot(text: string): Promise<string> {
    const digest = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(text),
    );
    return Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0'),
    ).join('');
}

async function report(state: WebDavState, status: WebDavStatus): Promise<void> {
    if (JSON.stringify(state.status) !== JSON.stringify(status)) {
        await writeState({ ...state, status });
    }
}

async function markSynced(
    state: WebDavState,
    baseHash: string,
    automatic: boolean | undefined,
): Promise<void> {
    if (
        automatic &&
        state.baseHash === baseHash &&
        state.status?.kind === 'synced'
    )
        return;
    await writeState({
        ...state,
        baseHash,
        lastSyncedAt: Date.now(),
        status: { kind: 'synced' },
    });
}

class LocalSnapshotChanged extends Error {
    constructor(snapshot: string) {
        super('同步期间本地收藏发生变化。');
        this.snapshot = snapshot;
    }

    readonly snapshot: string;
}

async function sync(state: WebDavState, options: SyncOptions): Promise<void> {
    const remote = await readWebDavFile(state.connection);
    const local = await readWorkspace();
    const localText = serializeSpaces(local.spaces);
    const localHash = await hashSnapshot(localText);

    if (!remote) {
        if (options.resolution) {
            throw new Error('远端同步文件已删除，请重新同步。');
        }
        await writeWebDavFile(state.connection, localText, null);
        await markSynced(state, localHash, options.automatic);
        return;
    }

    const remoteSpaces = parseRemoteSpaces(remote.text, local.settings);
    const remoteHash = await hashSnapshot(serializeSpaces(remoteSpaces));
    if (localHash === remoteHash) {
        await markSynced(state, localHash, options.automatic);
        return;
    }

    const { resolution } = options;
    let direction: 'local' | 'remote' | undefined;
    if (resolution) {
        // 旧弹窗只确认当时的连接及两份数据，状态被换连接重置后也要再确认。
        if (
            state.status?.kind === 'conflict' &&
            state.status.localHash === resolution.localHash &&
            state.status.remoteHash === resolution.remoteHash &&
            resolution.localHash === localHash &&
            resolution.remoteHash === remoteHash
        )
            direction = resolution.kind;
    } else if (state.baseHash === remoteHash) {
        direction = 'local';
    } else if (state.baseHash === localHash) {
        direction = 'remote';
    }

    if (!direction) {
        await report(state, { kind: 'conflict', localHash, remoteHash });
        return;
    }

    if (direction === 'local') {
        await writeWebDavFile(state.connection, localText, remote);
        // 网络请求期间可能有新收藏，基线只记录本次实际上传的数据。
        await markSynced(state, localHash, options.automatic);
        return;
    }

    try {
        // 网络请求在工作台锁之外；真正覆盖前在锁内校验本地未被另一页修改。
        await changeWorkspace((current) => {
            const snapshot = serializeSpaces(current.spaces);
            if (snapshot !== localText)
                throw new LocalSnapshotChanged(snapshot);
            return { ...current, spaces: remoteSpaces };
        });
    } catch (cause) {
        if (!(cause instanceof LocalSnapshotChanged)) throw cause;
        await report(state, {
            kind: 'conflict',
            localHash: await hashSnapshot(cause.snapshot),
            remoteHash,
        });
        return;
    }
    await markSynced(state, remoteHash, options.automatic);
}

export async function runWebDavSync(options: SyncOptions = {}): Promise<void> {
    if (!isExtension) return;
    // 与连接配置共用锁，旧服务器的响应不会覆盖新连接的记录。
    await navigator.locks.request(
        webDavStorageKey,
        { ifAvailable: options.automatic === true },
        async (lock) => {
            if (!lock) return;
            const state = await readWebDavState();
            if (!state || (options.automatic && !state.automatic)) return;
            try {
                await sync(state, options);
            } catch (cause) {
                await report(state, {
                    kind: 'error',
                    message:
                        cause instanceof Error
                            ? cause.message
                            : 'WebDAV 同步失败，请重试。',
                });
            }
        },
    );
}
