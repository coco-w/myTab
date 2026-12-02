import { isExtension } from './storage.ts';
import { iconUrlSchema } from './workspace.ts';

export interface OpenTab {
    id: number;
    title: string;
    url: string;
    iconUrl?: string;
}

function readWebTab(tab: chrome.tabs.Tab): OpenTab | undefined {
    // 浏览器设置页和扩展页不能作为普通网页恢复。
    if (tab.id === undefined || !tab.url || !/^https?:\/\//i.test(tab.url))
        return undefined;
    return {
        id: tab.id,
        title: tab.title || new URL(tab.url).hostname,
        url: tab.url,
        iconUrl: iconUrlSchema.safeParse(tab.favIconUrl).data,
    };
}

export async function readActiveTab(): Promise<OpenTab | undefined> {
    if (!isExtension) return undefined;
    // 工具栏弹窗没有自己的标签页，查询关联窗口里正在显示的网页。
    const [tab] = await chrome.tabs.query({
        active: true,
        currentWindow: true,
    });
    return tab ? readWebTab(tab) : undefined;
}

export async function readOpenTabs(): Promise<OpenTab[]> {
    if (!isExtension) return [];
    const tabs = await chrome.tabs.query({ currentWindow: true });
    return tabs.map(readWebTab).filter((tab) => tab !== undefined);
}

export function subscribeTabs(listener: () => void): () => void {
    if (!isExtension) return () => {};
    chrome.tabs.onCreated.addListener(listener);
    chrome.tabs.onRemoved.addListener(listener);
    chrome.tabs.onUpdated.addListener(listener);
    return () => {
        chrome.tabs.onCreated.removeListener(listener);
        chrome.tabs.onRemoved.removeListener(listener);
        chrome.tabs.onUpdated.removeListener(listener);
    };
}

export async function openCollection(urls: string[]): Promise<void> {
    if (!isExtension) throw new Error('批量打开需要先在 Chrome 中加载扩展');
    // 逐个创建后台标签页，保留工作台，不改变原有窗口和标签页。
    for (const url of urls) await chrome.tabs.create({ url, active: false });
}
