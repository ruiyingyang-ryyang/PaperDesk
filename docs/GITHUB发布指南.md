# 维护与发布指南

正常发布仍沿用版本化流程：更新版本号并推送到 `main` 后，Windows 工作流运行检查、构建安装版 / 免安装版 / 完整 ZIP，生成校验值，并根据对应的 `docs/releases/vX.Y.Z.md` 创建版本标签与 GitHub Release。

同一版本的后续维护（例如 V1.0.5 后续维护）可以按用户要求保留版本号：更新 README、CHANGELOG、使用指南和对应发布说明后推送到 `main`。源码、测试或 Windows 工作流变更会触发 Windows 构建，产物可从 Actions 运行页面下载；已存在的 Release 附件和版本标签会保持不变。若要让正式 Release 下载页提供新二进制，应发布新的版本号和标签。

[项目仓库](https://github.com/ruiyingyang-ryyang/PaperDesk) · [发布页](https://github.com/ruiyingyang-ryyang/PaperDesk/releases) · [返回主页](../README.md)

## 源码与发行文件

源码保存在 `main` 分支。普通用户下载 Releases 中的发行文件，GitHub 自动生成的 Source code ZIP 是开发源码。

- 安装版：`PaperDesk-Windows-x64-Setup.exe`。
- 免安装启动版：`PaperDesk-Windows-x64-Portable.exe`，首次运行自动解压至本机缓存。
- 完整 ZIP：`PaperDesk-Windows11-x64-v1.0.5.zip`，解压全部文件后运行 `PaperDesk.exe`。
- 校验文件：`SHA256SUMS.txt`，记录上述发行文件的 SHA-256。

发行文件作为 Release 附件上传，不放入 Git 源码提交。第三方声明与许可证必须随源码和打包资源保留。

## 本地验证

在 Windows 11 x64 中准备 Node.js 22.12+、npm 和 Git，执行：

```powershell
npm ci
npm test
npm run test:desktop
npm run build:win
npm run build:portable
npm run test:release
```

构建产物在 `dist/` 与 `release/`。桌面检查使用独立测试资料库和模拟 API，不使用真实研究库或付费密钥。

## 发布步骤

1. 更新项目版本和 `CHANGELOG.md`，维护 README 下载链接。
2. 使用 `scripts/export-github.cjs` 导出新的源码目录；脚本会生成对应的 `SOURCE_MANIFEST.sha256`，并检查可分发内容。
3. 提交并推送源码到 `main`。`package.json` 变化会自动触发 Windows 构建与发布；无需手动创建标签或上传附件。
4. 检查 GitHub Actions 状态、Release 下载链接、文件大小及 SHA-256，再确认 README 的启动步骤可复现。

正式 Release 的既有二进制附件保持稳定。若维护构建未提升版本号，用户应从相应 Windows build Actions 运行的 Artifacts 获取新包；该构建产物有保存期限，不替代正式 Release 附件。

## GitHub 自动检查

`Checks` 工作流检查依赖安装、自动测试和源码隐私规则。`Windows build` 可由维护者手动运行，构建安装版、免安装版与完整 ZIP 并保存下载产物。

自动检查配置在 `.github/workflows/`。不提交个人应用资料、浏览器缓存、API 密钥、依赖目录或构建缓存。安全问题按 [安全报告](../SECURITY.md) 处理。
