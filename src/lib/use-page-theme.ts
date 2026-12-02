import { useLayoutEffect } from 'react';
import type { Workspace } from './workspace.ts';

export function usePageTheme(theme: Workspace['settings']['theme'] = 'system') {
    useLayoutEffect(() => {
        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const apply = () => {
            document.documentElement.dataset.theme =
                theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
        };
        apply();
        media.addEventListener('change', apply);
        return () => media.removeEventListener('change', apply);
    }, [theme]);
}
