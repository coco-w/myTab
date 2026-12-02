import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function Dialog({
    title,
    description,
    children,
    onClose,
}: {
    title: string;
    description?: string;
    children: ReactNode;
    onClose: () => void;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const descriptionId = useId();
    useEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => element?.close();
    }, []);
    return (
        <dialog
            ref={dialog}
            className="modal"
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            onCancel={(event) => {
                // 由调用方决定能否关闭，避免保存过程中 Esc 只关掉原生对话框。
                event.preventDefault();
                onClose();
            }}
            onClick={(event) => {
                const bounds = event.currentTarget.getBoundingClientRect();
                if (
                    event.target === event.currentTarget &&
                    (event.clientX < bounds.left ||
                        event.clientX > bounds.right ||
                        event.clientY < bounds.top ||
                        event.clientY > bounds.bottom)
                )
                    onClose();
            }}
        >
            <div className="modal-heading">
                <h2 id={titleId}>{title}</h2>
                <button
                    className="icon-button"
                    type="button"
                    onClick={onClose}
                    aria-label="关闭对话框"
                >
                    <X size={19} />
                </button>
            </div>
            {description && (
                <p className="modal-description" id={descriptionId}>
                    {description}
                </p>
            )}
            {children}
        </dialog>
    );
}
