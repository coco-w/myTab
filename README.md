# myTab

一个本地保存数据的 Chrome 新标签页工作台。参考 [TabTab](https://www.tabtab.xyz/zh) 的空间、分组和三栏布局，自行实现核心交互。

支持工作空间、分组和链接的增删改，跨空间搜索，链接跨分组拖拽与排序，分组排序和批量打开，当前窗口标签页选择、拖入和批量保存，以及 JSON 备份导入导出。提供宫格 / 列表视图、专注模式和浅色 / 深色 / 跟随系统主题。首次打开内置可删除的示例收藏。

数据默认保存在浏览器，也可以选择自托管 WebDAV 同步。

## 开发与构建

使用 Node.js 当前 LTS（初始化时为 26）和 pnpm 11。

```sh
pnpm install
pnpm dev
pnpm build
```

`pnpm dev` 启动网页预览。普通网页中无法读取浏览器标签页，预览数据与扩展数据相互独立。

## 安装扩展

1. 从 Releases 下载 `mytab-extension.zip`，或从 Actions 最近一次成功运行的 Artifacts 下载，然后解压。[GitHub Releases](https://github.com/coco-w/myTab/releases) · [GitHub Actions](https://github.com/coco-w/myTab/actions/workflows/package-extension.yml)
2. 在 Edge 打开 `edge://extensions`，或在 Chrome 打开 `chrome://extensions`，启用「开发者模式」。
3. 点击「加载已解压的扩展程序」，选择解压后包含 `manifest.json` 的目录。
4. 新建标签页进入工作台。浏览器提示新标签页被替换时，选择保留更改。

本地开发可运行 `pnpm build`，并在第 3 步选择 `dist` 目录。修改代码后重新构建，在扩展管理页面点击刷新，再重新加载工作台。

`master` 每次推送会自动打包，也可以在 Actions 手动运行「打包浏览器扩展」。正式发布时，将 `package.json` 和 `public/manifest.json` 的版本设为相同的值，再为该提交推送对应的标签。例如版本为 `0.1.0` 时推送 `v0.1.0`，工作流会把同一个 ZIP 附到 GitHub Release。

## 使用与数据

- 浏览网页时，点击浏览器工具栏的 myTab 图标，选择工作空间和分组，再点「添加到分组」。收藏会保留网页标题、网址和图标。
- 左侧切换工作空间，中间管理收藏，右侧显示当前窗口的 HTTP / HTTPS 标签页及其图标。批量保存或拖入时会保存图标，相同分组内按完整网址去重。
- 在链接的编辑框中可以查看、修改或清空图标地址。浏览器未提供图标或图标加载失败时显示站点首字母。
- 创建或编辑工作空间时，可选择配色和 Lucide 图标。顶部左侧按钮和偏好设置都能切换工作空间栏的收起状态，收起后仅显示图标。
- 右侧标签页栏可关闭，并从顶部右侧重新打开。布局会在刷新后保留，关闭标签页栏后停止读取和监听当前标签页。
- 拖动链接到分组可以移动 / 排序；拖动分组标题旁的手柄可以排序。也可通过链接编辑框选择目标分组，通过分组菜单上移 / 下移。
- `Ctrl / Cmd + K` 聚焦跨空间搜索，`Esc` 清除搜索或退出专注模式。
- 「偏好设置 → 导入备份」支持 myTab 和 TabTab 的 JSON 备份。确认后替换全部空间。TabTab 导入保留 myTab 当前的偏好设置，myTab 备份则恢复其中的偏好设置。
- TabTab 导入会反转每个空间内的分组顺序，并保留空间顺序、分组内的链接顺序和可用的 HTTP / HTTPS 或内嵌图片图标。外部图片直接从备份中的地址加载，缺少图标或加载失败时显示站点首字母。
- 扩展使用 `chrome.storage.local`，网页预览使用 `localStorage`。多个工作台使用 Web Locks 串行写入，并同步其他页面的变更。
- `tabs` 权限用于读取当前窗口标签页标题和网址；`storage` 权限用于保存收藏与偏好设置。卸载扩展会清除扩展数据，请提前导出备份。

## WebDAV 同步

1. 在 WebDAV 服务上准备一个已有的可读写目录。在「偏好设置 → WebDAV 同步」输入目录的完整 URL、用户名和密码或应用密码。匿名目录可留空用户名和密码，推荐使用 HTTPS。
2. 保存连接后，在浏览器提示中允许访问该 WebDAV 站点。myTab 会在指定目录读写 `mytab.json`。在其他设备填写同一个目录和账号即可同步。
3. 开启自动同步后，打开工作台时会检查远端，收藏改动会在约 30 秒后合并发送，浏览器运行期间每 5 分钟还会检查一次。也可点击「立即同步」。
4. 首次连接到已有不同数据的远端，或上次同步后两侧均有改动时，选择「保留本机」或「保留远端」后才会覆盖另一份。

同步文件包含工作空间、分组、链接和图标。设备偏好、WebDAV 口令和同步记录保存在本机，不写入同步文件或导出备份。WebDAV 服务器需要支持条件写入和强 ETag，才能安全更新已有同步文件。断开连接会停止自动同步并移除本机连接配置。

## 检查

```sh
pnpm lint
pnpm build
pnpm test:workspace
pnpm test:webdav
```

两个测试命令各执行一个对应的测试文件，内部并发为 1，通过 systemd 用户 scope 限制内存 6 GiB、交换空间 1 GiB、时间 10 分钟。无法建立受限 scope 时停止执行，不直接运行测试。

## 代码位置

- `public/manifest.json`：Chrome Manifest V3、新标签页入口与权限。
- `src/workspace.page.tsx`：工作台布局、搜索、拖拽和标签页交互。
- `src/components/`：编辑、设置和确认对话框。
- `src/lib/workspace.ts`：数据结构、备份校验和收藏操作。
- `src/lib/storage.ts`：本地存储、并发写入和跨页面通知。
- `src/lib/tabs.ts`：Chrome 标签页 API。

仓库原有的开发规范及 `skills/` 目录予以保留。
