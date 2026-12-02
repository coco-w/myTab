import { useEffect, useState, type FormEvent } from 'react';
import { Dialog } from './dialog.tsx';
import { isExtension } from '../lib/storage.ts';
import {
    normalizeWebDavConnection,
    requestWebDavPermission,
    type WebDavConnection,
} from '../lib/webdav-client.ts';
import {
    clearWebDavSettings,
    readWebDavState,
    runWebDavSync,
    saveWebDavSettings,
    subscribeWebDavState,
    type WebDavState,
} from '../lib/webdav-sync.ts';

const emptyConnection: WebDavConnection = {
    url: '',
    username: '',
    password: '',
};

export function WebDavDialog({ onClose }: { onClose: () => void }) {
    const [state, setState] = useState<WebDavState>();
    const [loaded, setLoaded] = useState(false);
    const [draft, setDraft] = useState<WebDavConnection>();
    const [automaticDraft, setAutomaticDraft] = useState<boolean>();
    const [pending, setPending] = useState<'save' | 'sync' | 'disconnect'>();
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    useEffect(() => {
        if (!isExtension) return;
        let mounted = true;
        const refresh = () => {
            void readWebDavState()
                .then((value) => {
                    if (mounted) {
                        setState(value);
                        setLoaded(true);
                    }
                })
                .catch(() => {
                    if (mounted)
                        setError('读取 WebDAV 设置失败，请重新打开窗口。');
                });
        };
        const unsubscribe = subscribeWebDavState(refresh);
        refresh();
        return () => {
            mounted = false;
            unsubscribe();
        };
    }, []);

    const connection = draft ?? state?.connection ?? emptyConnection;
    const automatic = automaticDraft ?? state?.automatic ?? true;
    const dirty = Boolean(draft || automaticDraft !== undefined);
    const status = !dirty ? state?.status : undefined;
    const close = () => {
        if (!pending) onClose();
    };

    const change = (field: keyof WebDavConnection, value: string) => {
        setDraft({ ...connection, [field]: value });
        setError('');
        setNotice('');
    };

    const save = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (pending) return;
        setError('');
        setNotice('');
        setPending('save');
        try {
            const normalized = normalizeWebDavConnection(connection);
            // 浏览器只接受由用户点击直接触发的主机授权申请。
            if (!(await requestWebDavPermission(normalized))) {
                setError('未授予 WebDAV 站点访问权限。');
                return;
            }
            await saveWebDavSettings(normalized, automatic);
            setState(await readWebDavState());
            setDraft(undefined);
            setAutomaticDraft(undefined);
            setNotice(
                automatic
                    ? '连接已保存，自动同步已开启。'
                    : '连接已保存，可以立即同步。',
            );
        } catch (cause) {
            setError(
                cause instanceof Error
                    ? cause.message
                    : '保存 WebDAV 设置失败。',
            );
        } finally {
            setPending(undefined);
        }
    };

    const synchronize = async (choice?: 'local' | 'remote') => {
        if (pending || !state || dirty) return;
        setError('');
        setNotice('');
        setPending('sync');
        try {
            // 确认时带上看到的版本，避免覆盖用户尚未看见的后续修改。
            const resolution =
                choice && status?.kind === 'conflict'
                    ? {
                          kind: choice,
                          localHash: status.localHash,
                          remoteHash: status.remoteHash,
                      }
                    : undefined;
            await runWebDavSync({ resolution });
            setState(await readWebDavState());
        } catch (cause) {
            setError(
                cause instanceof Error ? cause.message : '同步失败，请重试。',
            );
        } finally {
            setPending(undefined);
        }
    };

    const disconnect = async () => {
        if (pending) return;
        setError('');
        setPending('disconnect');
        try {
            await clearWebDavSettings();
            setState(undefined);
            setDraft(undefined);
            setAutomaticDraft(undefined);
            setNotice('已断开连接，本机收藏仍保留。');
        } catch {
            setError('断开连接失败，请重试。');
        } finally {
            setPending(undefined);
        }
    };

    return (
        <Dialog
            title="WebDAV 同步"
            description="同步工作空间、分组和链接。主题、侧栏设置和连接凭据保存在本机。"
            onClose={close}
        >
            {!isExtension ? (
                <p className="modal-description">
                    请在 Edge 或 Chrome 扩展中配置 WebDAV。
                </p>
            ) : loaded ? (
                <form
                    onSubmit={(event) => {
                        void save(event);
                    }}
                >
                    <fieldset
                        className="editor-fields"
                        disabled={Boolean(pending)}
                    >
                        <label className="field-label">
                            WebDAV 目录地址
                            <input
                                type="url"
                                required
                                value={connection.url}
                                onChange={(event) =>
                                    change('url', event.target.value)
                                }
                                placeholder="https://dav.example.com/mytab/"
                            />
                        </label>
                        <label className="field-label">
                            用户名
                            <input
                                value={connection.username}
                                onChange={(event) =>
                                    change('username', event.target.value)
                                }
                                autoComplete="off"
                            />
                        </label>
                        <label className="field-label">
                            密码或应用密码
                            <input
                                type="password"
                                value={connection.password}
                                onChange={(event) =>
                                    change('password', event.target.value)
                                }
                                autoComplete="off"
                            />
                        </label>
                        <label className="toggle-field">
                            <strong>自动同步</strong>
                            <input
                                type="checkbox"
                                checked={automatic}
                                onChange={(event) => {
                                    setAutomaticDraft(event.target.checked);
                                    setNotice('');
                                }}
                            />
                        </label>
                        {state && !dirty && (
                            <div className="webdav-status">
                                <p role="status">
                                    {state.lastSyncedAt
                                        ? `上次同步 ${new Date(state.lastSyncedAt).toLocaleString('zh-CN')}`
                                        : '尚未完成同步'}
                                </p>
                                {status?.kind === 'conflict' && (
                                    <>
                                        <p role="alert">
                                            本机和远端的收藏不同。选择要保留的一份后，它将覆盖另一份。
                                        </p>
                                        <div className="flex flex-wrap gap-2">
                                            <button
                                                type="button"
                                                className="button secondary"
                                                onClick={() => {
                                                    void synchronize('local');
                                                }}
                                            >
                                                保留本机
                                            </button>
                                            <button
                                                type="button"
                                                className="button secondary"
                                                onClick={() => {
                                                    void synchronize('remote');
                                                }}
                                            >
                                                保留远端
                                            </button>
                                        </div>
                                    </>
                                )}
                                {status?.kind === 'error' && (
                                    <p className="form-error" role="alert">
                                        {status.message}
                                    </p>
                                )}
                            </div>
                        )}
                        {notice && (
                            <p className="modal-description" role="status">
                                {notice}
                            </p>
                        )}
                        <div className="modal-actions webdav-actions">
                            {state && (
                                <button
                                    type="button"
                                    className="button secondary"
                                    onClick={() => {
                                        void disconnect();
                                    }}
                                >
                                    断开连接
                                </button>
                            )}
                            <button
                                type="button"
                                className="button secondary"
                                disabled={!state || dirty}
                                onClick={() => {
                                    void synchronize();
                                }}
                            >
                                立即同步
                            </button>
                            <button type="submit" className="button primary">
                                保存连接
                            </button>
                        </div>
                    </fieldset>
                </form>
            ) : (
                !error && (
                    <p className="modal-description" role="status">
                        正在读取同步设置…
                    </p>
                )
            )}
            {pending && (
                <p className="webdav-progress" role="status">
                    {pending === 'sync'
                        ? '正在同步…'
                        : pending === 'save'
                          ? '正在保存连接…'
                          : '正在断开连接…'}
                </p>
            )}
            {error && (
                <p className="form-error" role="alert">
                    {error}
                </p>
            )}
        </Dialog>
    );
}
