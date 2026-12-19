# DashPlayer 本地定制

本项目基于官方 DashPlayer 仓库进行本地定制。首次运行 `build.cmd` 时会自动把上游仓库克隆到被 Git 忽略的 `Upstream` 目录。上游地址和分支与功能开关统一配置在 `config.json`。

## 使用

- 双击 `build.cmd`，使用本地上游代码、已安装的依赖和已准备的资源打包。
- 运行 `build.cmd --update`，按 `config.json` 的 `upstream.tag` 拉取并切换到官方 `v7.2.2`，再安装锁定依赖、构建移动端页面、下载所需资源并打包。
- 普通构建会校验上游提交。升级时修改 `upstream.tag` 并运行 `build.cmd --update`。删除该字段后，更新会切回 `upstream.branch` 并快进到该分支的最新提交。
- 产物位于 `out/DashPlayer-win32-x64/dashplayer.exe`，请保留整个目录。
- 修改 `config.json` 后重新打包。打包前请退出播放器，避免覆盖正在运行的文件。

需要 Windows x64、Git、Node.js 和 npm。脚本会按上游 `.nvmrc` 下载独立 Node.js 与 Corepack 到 `.runtime`，不会替换系统 Node.js。

## 单句云端重识别

在「设置 → 服务与资源 → 单句云端识别」选择 Cloud Services 中已保存的模型。选择即保存，识别时复用当前云服务的地址和密钥，独立于视频学习的模型选择。仅支持可接收 Responses 音频输入的 OpenAI 兼容服务。若模型已移除，需重新选择。

单句识别只使用 Cloud Services 的地址和密钥，本地单句识别配置只保存所选模型名，不读取旧中转站配置。单句音频只发送至 `/v1/responses`，请求失败不会自动重试或改用其他接口。

在普通播放的字幕工具栏点击波形按钮，播放暂停。只有点击「上传本句识别」才会发送本地文件第一条音轨的当前句音频（本句最长 60 秒，前后各多截取最多 1 秒）、本句字幕及前后各最多 3 句字幕，可能产生费用。模型根据片段内的目标时间范围仅转写本句，字幕只作可能有误的参考，听不清的部分用 [inaudible] 标记。可编辑识别结果再点「应用」，也可直接手动修正或「恢复原文」。修正保存在本机，影响主字幕、全屏、侧栏和发送的原文，不改写字幕文件、时间轴或翻译缓存。整片识别仍使用本地 Parakeet。

## 维护

构建会把上游索引中的文件导出到 `.work`，复用依赖，并复制资源和独立模块。适配器根据上游 TypeScript 语法树生成覆盖内容。业务逻辑位于 `modules`，上游节点变化导致适配失败时，根据错误文件检查 `adapters` 对应模块。

`.work` 会在下次构建时清理，`Upstream`、`.runtime`、`.work` 和 `out` 均由 Git 忽略。

播放器适配入口为 `adapters/player.cjs`。同名子目录中的 `layout`、`controls`、`subtitles`、`playback` 分别负责布局、控制栏、字幕和播放行为。每个目标文件只注册一次，节点缺失、匹配不唯一、修改重叠或语法错误都会终止适配。

- `chatgptPanel` 开启时，三栏初始比例为 50∶25∶25，恢复布局按钮设为 50∶20∶30。侧栏可浏览 HTTP(S) 页面，`subtitleSend` 只向 `https://chatgpt.com` 发送字幕。处理期间按钮暂时禁用。
- `smartSentence` 开启时，半句追加到草稿，整句追加后提交。若网页未确认提交，请先检查对话和草稿，避免手动重发。
- `dualPhonetic` 和 `autoPronunciation` 依赖 `youdaoDictionary`。查词合并同词的并发请求，内存中最多保留最近使用的 256 个词条，手动刷新优先。

## 本地验证

在已准备好本地依赖的项目根目录运行。模块和适配器测试使用支持直接加载 TypeScript 的 Node.js，可使用 `.runtime` 下已安装的 Node.js 22.23.4。适配器测试仅读取本地上游，在内存里检查多种配置。

```powershell
node --test tests/modules.test.cjs tests/adapters.test.cjs
```

字幕发送测试需要 Electron 可执行文件。若本机已有独立测试环境，可运行以下命令，也可用本机 Electron 的实际路径替换第一项。测试在独立会话中用内存页面模拟输入和提交，无需登录，不向真实网站发送字幕。

```powershell
& .\.runtime\gpt-check\electron.exe --disable-background-networking .\tests\sideWebBridge.cjs
```
