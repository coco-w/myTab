export interface WebDavConnection {
    url: string;
    username: string;
    password: string;
}

const fileName = 'mytab.json';
const maxFileBytes = 10 * 1024 * 1024;
const timeoutMs = 20_000;

export function normalizeWebDavConnection(
    connection: WebDavConnection,
): WebDavConnection {
    let directory: URL;
    try {
        directory = new URL(connection.url.trim());
    } catch {
        throw new Error('请输入完整的 WebDAV 目录地址。');
    }
    if (directory.protocol !== 'http:' && directory.protocol !== 'https:') {
        throw new Error('WebDAV 目录地址必须使用 HTTP 或 HTTPS。');
    }
    if (
        directory.username ||
        directory.password ||
        /[?#]/.test(directory.href)
    ) {
        throw new Error('WebDAV 目录地址不能包含凭据、查询参数或锚点。');
    }
    const username = connection.username.trim();
    const { password } = connection;
    if (username.includes(':')) throw new Error('WebDAV 用户名不能包含冒号。');
    if (Boolean(username) !== Boolean(password)) {
        throw new Error('请填写用户名和密码，或将两项都留空。');
    }
    if (!directory.pathname.endsWith('/')) directory.pathname += '/';
    return { url: directory.href, username, password };
}

export function requestWebDavPermission(
    connection: WebDavConnection,
): Promise<boolean> {
    const directory = new URL(normalizeWebDavConnection(connection).url);
    // 用户手势只用于授权当前服务器，后台同步不会请求新权限。
    return chrome.permissions.request({ origins: [`${directory.origin}/*`] });
}

function authHeader(username: string, password: string): string {
    // Basic 认证编码的是 UTF-8 字节，不能直接对 Unicode 凭据调用 btoa。
    const bytes = new TextEncoder().encode(`${username}:${password}`);
    return `Basic ${btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''))}`;
}

function checkWebDavResponse(response: Response): void {
    if (response.ok) return;
    const messages: Partial<Record<number, string>> = {
        401: 'WebDAV 认证失败，请检查用户名和密码或应用密码。',
        403: 'WebDAV 拒绝访问，请检查同步目录的读写权限。',
        404: 'WebDAV 找不到同步目录，请确认目录已经创建。',
        405: 'WebDAV 服务器不支持此操作，请检查地址和写入权限。',
        409: 'WebDAV 找不到同步文件的上级目录，请先创建目录。',
        412: '远端数据已被其他设备修改，请重新同步。',
        423: 'WebDAV 同步文件已被服务器锁定，请稍后重试。',
        507: 'WebDAV 服务器的存储空间不足。',
    };
    throw new Error(
        messages[response.status] ??
            `WebDAV 请求失败（HTTP ${response.status}）。`,
    );
}

async function requestWebDavFile<T>(
    connection: WebDavConnection,
    init: RequestInit,
    handle: (response: Response) => T | Promise<T>,
): Promise<T> {
    const { url, username, password } = normalizeWebDavConnection(connection);
    const headers = new Headers(init.headers);
    if (username) headers.set('Authorization', authHeader(username, password));
    const signal = AbortSignal.timeout(timeoutMs);
    try {
        const response = await fetch(new URL(fileName, url), {
            ...init,
            headers,
            signal,
            cache: 'no-store',
            // 只向配置的服务器发送显式凭据，不跟随跳转或借用浏览器登录状态。
            redirect: 'error',
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
        });
        try {
            return await handle(response);
        } finally {
            if (!response.bodyUsed)
                await response.body?.cancel().catch(() => {});
        }
    } catch (cause) {
        if (signal.aborted) throw new Error('WebDAV 请求超时，请稍后重试。');
        if (cause instanceof TypeError) {
            throw new Error(
                '无法连接 WebDAV，请检查网络、证书和无需跳转的目录地址。',
            );
        }
        throw cause;
    }
}

async function readBoundedText(response: Response): Promise<string> {
    if (Number(response.headers.get('Content-Length')) > maxFileBytes) {
        throw new Error('WebDAV 同步文件超过 10 MiB。');
    }
    const reader = response.body?.getReader();
    if (!reader) return '';

    const chunks: Uint8Array[] = [];
    let bytesRead = 0;
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            // 响应可能省略长度或使用压缩，因此也限制实际读取的字节数。
            bytesRead += value.byteLength;
            if (bytesRead > maxFileBytes) {
                throw new Error('WebDAV 同步文件超过 10 MiB。');
            }
            chunks.push(value);
        }
    } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
    }

    const bytes = new Uint8Array(bytesRead);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        throw new Error('WebDAV 同步文件不是有效的 UTF-8 文本。');
    }
}

export function readWebDavFile(
    connection: WebDavConnection,
): Promise<{ text: string; etag: string | null } | null> {
    return requestWebDavFile(
        connection,
        { method: 'GET' },
        async (response) => {
            if (response.status === 404) return null;
            checkWebDavResponse(response);
            const text = await readBoundedText(response);
            return { text, etag: response.headers.get('ETag') };
        },
    );
}

export async function writeWebDavFile(
    connection: WebDavConnection,
    text: string,
    remote: { etag: string | null } | null,
): Promise<void> {
    if (new Blob([text]).size > maxFileBytes) {
        throw new Error('本地同步数据超过 10 MiB，无法上传。');
    }
    const headers = new Headers({
        'Content-Type': 'application/json; charset=utf-8',
    });
    if (!remote) {
        // 只在文件仍不存在时创建，避免两台设备同时初始化互相覆盖。
        headers.set('If-None-Match', '*');
    } else {
        const { etag } = remote;
        // If-Match 必须使用强 ETag，通配符或弱 ETag 不能保护远端改动。
        if (!etag || !/^"[!#-~\u0080-\u00ff]*"$/.test(etag)) {
            throw new Error('服务器未返回强 ETag，无法安全覆盖远端同步文件。');
        }
        headers.set('If-Match', etag);
    }
    await requestWebDavFile(
        connection,
        { method: 'PUT', headers, body: text },
        checkWebDavResponse,
    );
}
