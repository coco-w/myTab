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
            // 清单直接引用两个页面和后台脚本，构建时都需要生成入口。
            input: {
                workspace: resolve(import.meta.dirname, 'index.html'),
                popup: resolve(import.meta.dirname, 'popup.html'),
                background: resolve(import.meta.dirname, 'src/background.ts'),
            },
            output: {
                // 浏览器通过清单中的固定路径加载后台脚本。
                entryFileNames: (chunk) =>
                    chunk.name === 'background'
                        ? 'background.js'
                        : 'assets/[name]-[hash].js',
            },
        },
    },
    server: { host: '127.0.0.1' },
});
