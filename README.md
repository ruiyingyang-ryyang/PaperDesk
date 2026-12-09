# PaperDesk

面向科研阅读的 Windows 工作台：检索论文、整理文献、阅读摘要、提问与写作。

[下载最新版 Windows 安装程序](https://github.com/ruiyingyang-ryyang/PaperDesk/releases/latest) · [使用指南](docs/使用指南.md) · [更新说明](docs/releases/v1.0.6.md) · [问题反馈](https://github.com/ruiyingyang-ryyang/PaperDesk/issues)

## 当前版本 · V1.0.6

- 移除「常用论文」界面与操作入口；升级和「重新开始」均保留本机已有 PDF 与标注数据，JSON 备份仍兼容这些资料。
- 检索设置和推送设置移除关键词组示例提示及作者检索提示文字。
- 作者检索支持单作者和作者组。用 & 连接同组共同作者，用分号连接多个作者条件组；组内作者必须共同出现在论文中，组间任一组命中即可。作者姓名和机构按相同分组、相同顺序对应。
- 作者身份、机构或角色无法由来源核实时，保留符合共同署名条件的论文并标记「待核实」；来源明确显示机构或角色不匹配时仍会排除。
- arXiv 检索支持关键词与作者组。
- GitHub Releases 页面保留历史版本记录；旧二进制附件已退役，只有最新版 Release 提供安装程序。

## 安装与数据

从最新版 Release 下载 Windows x64 安装程序并运行。更新会继续使用当前 Windows 用户的 PaperDesk 资料。应用数据位于 %APPDATA%\PaperDesk；重置会保留研究想法、本机 PDF 与标注数据、API 密钥和连接模型。

本程序不附带 API 额度。论文检索需配置 SerpApi；AI 功能需配置 DeepSeek 或 OpenAI API 密钥。API 额度和费用由服务商管理。
