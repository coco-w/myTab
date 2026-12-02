import {
    createInitialWorkspace,
    workspaceSchema,
    type Workspace,
} from './workspace.ts';

export const isExtension =
    typeof chrome !== 'undefined' && Boolean(chrome.runtime?.id);
// 网页预览和扩展各自存储，扩展数据不会写入访问过的网站。
export const workspaceStorageKey = 'mytab.workspace.v1';

export async function readWorkspace(): Promise<Workspace> {
    const value: unknown = isExtension
        ? (await chrome.storage.local.get(workspaceStorageKey))[
              workspaceStorageKey
          ]
        : JSON.parse(localStorage.getItem(workspaceStorageKey) ?? 'null');
    return value == null
        ? createInitialWorkspace()
        : workspaceSchema.parse(value);
}

async function persist(workspace: Workspace): Promise<Workspace> {
    const checked = workspaceSchema.parse(workspace);
    if (isExtension)
        await chrome.storage.local.set({ [workspaceStorageKey]: checked });
    else localStorage.setItem(workspaceStorageKey, JSON.stringify(checked));
    return checked;
}

export function changeWorkspace(
    transform: (workspace: Workspace) => Workspace,
): Promise<Workspace> {
    // 多个新标签页共享同一把锁，修改前读取最新数据，防止旧页面覆盖新收藏。
    return navigator.locks.request(workspaceStorageKey, async () =>
        persist(transform(await readWorkspace())),
    );
}

export function replaceWorkspace(workspace: Workspace): Promise<Workspace> {
    return navigator.locks.request(workspaceStorageKey, () =>
        persist(workspace),
    );
}

export function subscribeWorkspace(listener: () => void): () => void {
    if (isExtension) {
        const onChange = (
            changes: Record<string, chrome.storage.StorageChange>,
            area: string,
        ) => {
            if (area === 'local' && workspaceStorageKey in changes) listener();
        };
        chrome.storage.onChanged.addListener(onChange);
        return () => chrome.storage.onChanged.removeListener(onChange);
    }
    const onStorage = (event: StorageEvent) => {
        if (event.key === workspaceStorageKey || event.key === null) listener();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
}
