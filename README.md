# PaperDesk

面向科研阅读的 Windows 工作台，支持文献检索、本机 PDF 解读、笔记、对话与学术写作。

[Windows x64 下载](https://github.com/ruiyingyang-ryyang/PaperDesk/releases/latest) · [使用指南](docs/使用指南.md) · [更新说明](docs/releases/v1.0.7.md) · [问题反馈](https://github.com/ruiyingyang-ryyang/PaperDesk/issues)

## 当前版本 V1.0.7

- 在「工作台 → 论文理解」导入 PDF，生成通俗解说、专业说明、实验与图表详解，支持星标和备份。
- 按作者检索可输入任意数量的作者组，同组取交集，各组取并集。第一作者标蓝，通讯作者标红，双重身份使用红蓝渐变。
- 「研究想法」移至「快速写作」。重新开始时保留已保存的检索设置。已移除定时推送。

程序沿用当前 Windows 用户的 PaperDesk 资料。升级前请从系统托盘退出旧版。使用 AI 前需配置 DeepSeek 或 OpenAI 密钥。使用 Google Scholar 检索需配置 SerpApi。服务额度与费用由相应服务商管理。

## 源码构建

在 Windows x64 上使用 Node.js 22.13 或更高版本。执行 `npm ci` 后可运行 `npm test` 和 `npm start`。首次运行会准备固定版本的 PDF.js 浏览器资源，离线构建可将环境变量 `PAPERDESK_PDFJS_DIR` 指向已解压的 pdfjs-dist 5.6.205 目录。应用运行时无需联网下载解析器。

执行 `npm run build:win` 生成 Windows 安装包，再执行 `npm run build:portable` 和 `npm run test:release` 构建免安装版并核对打包内容。
