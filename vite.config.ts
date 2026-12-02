import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
    // 扩展从 chrome-extension:// 加载，所有构建资源使用相对路径。
    base: './',
    plugins: [react(), tailwindcss()],
    build: {
        target: 'chrome120',
        rolldownOptions: {
            // 清单直接引用这两个页面，构建时都需要生成入口。
            input: {
                workspace: resolve(import.meta.dirname, 'index.html'),
                popup: resolve(import.meta.dirname, 'popup.html'),
            },
        },
    },
    server: { host: '127.0.0.1' },
});
