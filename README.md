# PaperDesk

面向科研阅读的 Windows 工作台，支持文献检索、本机 PDF 解读、笔记、对话与学术写作。

[Windows x64 下载](https://github.com/ruiyingyang-ryyang/PaperDesk/releases/latest) · [使用指南](docs/使用指南.md) · [更新说明](docs/releases/v1.0.9.md) · [问题反馈](https://github.com/ruiyingyang-ryyang/PaperDesk/issues)

## 当前版本 V1.0.9

- 在「检索设置 → 按作者检索」新增「常用作者」。姓名和学校或机构成对保存，输入、列表和回填内容均用红色显示。支持编辑、删除、替换和追加，同名作者可按机构区分。
- 常用作者单独保存在本机，重启或点击「重新开始」后仍会保留。只有填入并保存检索设置后，所选作者才会用于检索。
- 移除论文筛选、快速检索、辅助写作、全部论文、星标收藏、检索设置和运行记录的标题下方说明。移除快速检索输入框下方的快捷键提示，保留 Enter 发送和 Shift+Enter 换行。

程序沿用当前 Windows 用户的 PaperDesk 资料。升级前请从系统托盘退出旧版。使用 AI 前需配置 DeepSeek 或 OpenAI 密钥。使用 Google Scholar 检索需配置 SerpApi。服务额度与费用由相应服务商管理。

## 源码构建

在 Windows x64 上使用 Node.js 22.13 或更高版本。执行 `npm ci` 后可运行 `npm test` 和 `npm start`。首次运行会准备固定版本的 PDF.js 浏览器资源，离线构建可将环境变量 `PAPERDESK_PDFJS_DIR` 指向已解压的 pdfjs-dist 5.6.205 目录。应用运行时无需联网下载解析器。

执行 `npm run build:win` 生成 Windows 安装包，再执行 `npm run build:portable` 和 `npm run test:release` 构建免安装版并核对打包内容。
