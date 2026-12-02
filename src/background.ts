import { workspaceStorageKey } from './lib/storage.ts';
import {
    readWebDavState,
    runWebDavSync,
    webDavStorageKey,
} from './lib/webdav-sync.ts';

const periodAlarm = 'mytab-webdav-periodic';
const changesAlarm = 'mytab-webdav-local-change';
const lastAttemptKey = 'mytab-webdav-last-automatic-attempt';
const minimumOpenInterval = 30_000;

let scheduled = Promise.resolve();
let automaticSync: Promise<void> | undefined;

function field(value: unknown, key: string): unknown {
    return typeof value === 'object' &&
        value !== null &&
        Object.hasOwn(value, key)
        ? Reflect.get(value, key)
        : undefined;
}

function configurationChanged(change: chrome.storage.StorageChange): boolean {
    const previous = field(change.oldValue, 'connection');
    const next = field(change.newValue, 'connection');
    return (
        field(change.oldValue, 'automatic') !==
            field(change.newValue, 'automatic') ||
        ['url', 'username', 'password'].some(
            (key) => field(previous, key) !== field(next, key),
        )
    );
}

function scheduleSync(soon = false) {
    // 串行处理闹钟更新，确保启停连续切换时，最后一次设置生效。
    scheduled = scheduled
        .then(async () => {
            const state = await readWebDavState();
            if (!state?.automatic) {
                await chrome.alarms.clear(periodAlarm);
                await chrome.alarms.clear(changesAlarm);
                return;
            }
            if (!(await chrome.alarms.get(periodAlarm))) {
                await chrome.alarms.create(periodAlarm, { periodInMinutes: 5 });
            }
            // 至多保留一个近期开启的闹钟，连续改动不会反复请求远端。
            if (soon && !(await chrome.alarms.get(changesAlarm))) {
                await chrome.alarms.create(changesAlarm, {
                    delayInMinutes: 0.5,
                });
            }
        })
        .catch(() => {
            console.warn('[myTab] 无法更新 WebDAV 自动同步计划');
        });
}

function synchronize(openedWorkspace = false): Promise<void> {
    if (automaticSync) return automaticSync;
    automaticSync = (async () => {
        const state = await readWebDavState();
        if (!state?.automatic) return;

        // 在浏览器会话存储中节流，即使后台脚本休眠后重启也不会每次开页都请求。
        const now = Date.now();
        if (openedWorkspace) {
            const previous: unknown = (
                await chrome.storage.session.get(lastAttemptKey)
            )[lastAttemptKey];
            const lastAttempt = typeof previous === 'number' ? previous : 0;
            if (
                now - Math.max(lastAttempt, state.lastSyncedAt ?? 0) <
                minimumOpenInterval
            )
                return;
        }
        await chrome.storage.session.set({ [lastAttemptKey]: now });
        await runWebDavSync({ automatic: true });
    })()
        .catch(() => {
            // 同步引擎负责记录具体失败原因，后台日志不输出连接信息。
            console.warn('[myTab] WebDAV 自动同步未完成');
        })
        .finally(() => {
            automaticSync = undefined;
        });
    return automaticSync;
}

chrome.runtime.onInstalled.addListener(() => scheduleSync());
chrome.runtime.onStartup.addListener(() => scheduleSync());

chrome.alarms.onAlarm.addListener(({ name }) => {
    if (name === periodAlarm || name === changesAlarm) void synchronize();
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const config = changes[webDavStorageKey];
    if (config && configurationChanged(config)) scheduleSync(true);

    const workspace = changes[workspaceStorageKey];
    if (
        workspace &&
        JSON.stringify(field(workspace.oldValue, 'spaces')) !==
            JSON.stringify(field(workspace.newValue, 'spaces'))
    )
        scheduleSync(true);
});

chrome.runtime.onMessage.addListener((message: unknown, _sender, respond) => {
    if (field(message, 'type') !== 'mytab-webdav-workspace-open') return false;
    void synchronize(true).then(() => respond());
    return true;
});

// Chrome 的任务闹钟可能在浏览器重启时丢失，每次后台脚本启动时校验周期闹钟。
scheduleSync();
