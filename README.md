# PaperDesk

面向科研阅读的 Windows 工作台，支持文献检索、本机 PDF 解读、笔记、对话与学术写作。

[Windows x64 下载](https://github.com/ruiyingyang-ryyang/PaperDesk/releases/latest) · [使用指南](docs/使用指南.md) · [更新说明](docs/releases/v1.1.0.md) · [问题反馈](https://github.com/ruiyingyang-ryyang/PaperDesk/issues)

## 当前版本 V1.1.0

- **论文理解**会在报告顶部新增一段简短概述，用生活类比说明研究问题、核心做法与主要发现。下方保留「通俗解说」「论文解读」「实验与图表详解」三个选项。移除页面副标题，将原「论文理论（专业说明）」改为「论文解读」。
- **长论文**按页数、文字量和图像数分批处理。某一批超限时，程序会尝试拆分该批。单页或整篇解读被截断时，程序会尝试从断点续写或精简重试。汇总时保留各批完整的实验与图表记录。
- **API 用量与余量**将「刷新查询」固定在弹窗右下角，增大点击区域。滚动用量明细时，按钮和上次查询时间保持可见。
- **按作者检索**中，日间模式下的普通输入为黑色。常用作者名单和完全匹配名单的姓名、机构组合保留红色。夜间模式下，普通文字随主题调整。

程序沿用当前 Windows 用户的 PaperDesk 资料。升级前请从系统托盘退出旧版。使用 AI 前需配置 DeepSeek 或 OpenAI 密钥。使用 Google Scholar 检索需配置 SerpApi。服务额度与费用由相应服务商管理。

## 源码构建

在 Windows x64 上使用 Node.js 22.13 或更高版本。执行 `npm ci` 后可运行 `npm test` 和 `npm start`。首次运行会准备固定版本的 PDF.js 浏览器资源，离线构建可将环境变量 `PAPERDESK_PDFJS_DIR` 指向已解压的 pdfjs-dist 5.6.205 目录。应用运行时无需联网下载解析器。

执行 `npm run build:win` 生成 Windows 安装包，再执行 `npm run build:portable` 和 `npm run test:release` 构建免安装版并核对打包内容。
