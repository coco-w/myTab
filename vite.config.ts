import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
    // 扩展从 chrome-extension:// 加载，所有构建资源使用相对路径。
    base: './',
    plugins: [react(), tailwindcss()],
    build: { target: 'chrome120' },
    server: { host: '127.0.0.1' },
});
