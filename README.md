# DashPlayer 本地定制

本项目基于官方 DashPlayer 仓库进行本地定制。首次运行 `build.cmd` 时会自动把上游仓库克隆到被 Git 忽略的 `Upstream` 目录。上游地址和分支与功能开关统一配置在 `config.json`。

## 使用

- 双击 `build.cmd`，使用本地上游代码、已安装的依赖和已准备的资源打包。
- 运行 `build.cmd --update`，先快进更新上游，再安装锁定依赖、构建移动端页面、下载所需资源并打包。
- 产物位于 `out/DashPlayer-win32-x64/dashplayer.exe`，请保留整个目录。
- 修改 `config.json` 后重新打包。打包前请退出播放器，避免覆盖正在运行的文件。

需要 Windows x64、Git、Node.js 和 npm。脚本会按上游 `.nvmrc` 下载独立 Node.js 与 Corepack 到 `.runtime`，不会替换系统 Node.js。

## 维护

构建会把上游索引中的文件导出到 `.work`，复用依赖，并复制资源和独立模块。适配器根据上游 TypeScript 语法树生成覆盖内容。业务逻辑位于 `modules`，上游节点变化导致适配失败时，根据错误文件检查 `adapters` 对应模块。

`.work` 会在下次构建时清理，`Upstream`、`.runtime`、`.work` 和 `out` 均由 Git 忽略。
