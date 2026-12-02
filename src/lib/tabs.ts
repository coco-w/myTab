import { isExtension } from './storage.ts';
import { iconUrlSchema } from './workspace.ts';

export interface OpenTab {
    id: number;
    title: string;
    url: string;
    iconUrl?: string;
}

export async function readOpenTabs(): Promise<OpenTab[]> {
    if (!isExtension) return [];
    const tabs = await chrome.tabs.query({ currentWindow: true });
    // 浏览器设置页和扩展页不能作为普通网页恢复，因此不加入待保存列表。
    return tabs.flatMap((tab) =>
        tab.id !== undefined && tab.url && /^https?:\/\//i.test(tab.url)
            ? [
                  {
                      id: tab.id,
                      title: tab.title || new URL(tab.url).hostname,
                      url: tab.url,
                      // 页面加载时图标可能尚未就绪，后续 onUpdated 会重新读取。
                      iconUrl: iconUrlSchema.safeParse(tab.favIconUrl).data,
                  },
              ]
            : [],
    );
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
