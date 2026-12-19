# PaperDesk

面向科研阅读的 Windows 工作台，支持文献检索、本机 PDF 解读、笔记、对话与学术写作。

[Windows x64 下载](https://github.com/ruiyingyang-ryyang/PaperDesk/releases/latest) · [使用指南](docs/使用指南.md) · [更新说明](docs/releases/v1.0.8.md) · [问题反馈](https://github.com/ruiyingyang-ryyang/PaperDesk/issues)

## 当前版本 V1.0.8

- 侧栏的「资料存档」包含「全部论文」和「星标收藏」。
- 「论文理解」可选 DeepSeek 或 GPT，也可沿用检索设置。论文理论（专业说明）默认跟随本次解读，支持单独选择另一接口。两者从检索设置读取对应的密钥和模型，不改变全局设置。选择不同接口时，理论服务也会收到论文文本及整理后的证据。开启图像功能时，页面图像仅发送到主解读接口。
- 「重新开始」保留快速检索的历史对话、当前会话、未发送的草稿、历史搜索词和接口选择。草稿和历史搜索词仅在本次运行中保留。论文列表、星标、论文解读、标签和运行记录仍会清空。

程序沿用当前 Windows 用户的 PaperDesk 资料。升级前请从系统托盘退出旧版。使用 AI 前需配置 DeepSeek 或 OpenAI 密钥。使用 Google Scholar 检索需配置 SerpApi。服务额度与费用由相应服务商管理。

## 源码构建

在 Windows x64 上使用 Node.js 22.13 或更高版本。执行 `npm ci` 后可运行 `npm test` 和 `npm start`。首次运行会准备固定版本的 PDF.js 浏览器资源，离线构建可将环境变量 `PAPERDESK_PDFJS_DIR` 指向已解压的 pdfjs-dist 5.6.205 目录。应用运行时无需联网下载解析器。

执行 `npm run build:win` 生成 Windows 安装包，再执行 `npm run build:portable` 和 `npm run test:release` 构建免安装版并核对打包内容。
