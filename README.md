# WeRC

Windows 本机微信工具，支持桌面操作与 Bot 接入。  
A local WeChat companion for Windows, with a desktop app and bot integration.

[下载 / Download](https://github.com/RulerCor/WeRC/releases/latest) · 安装版 / Installer · 便携版 / Portable

![WeRC 连接首页 / WeRC connection screen](media/werc-welcome.png)

[实时消息示例 / Recent messages](media/werc-inbox.png) · [Bot 接入示例 / Bot access](media/werc-desktop.png) · [使用说明 / User guide](docs/usage.md)

## 功能 / Features

- 按 `Ctrl+K` 查找功能，按 `Alt+←` 或 `Alt+→` 切换页面。 / Use `Ctrl+K` to find features and `Alt+Left` or `Alt+Right` to navigate page history.
- 在微信会话、实时新消息和离线归档间切换。按收件人保留文字草稿，在发送队列核对任务和回执。 / Switch between conversations, recent arrivals and offline snapshots. Keep separate drafts per recipient and check task status in the send queue.
- 消息收发，浏览和导出聊天资料。 / Send and receive messages, browse and export chat data.
- 离线归档、语音转写。 / Offline archives and voice transcription.
- 本机 HTTP API 与 MCP，附离线 API 文档。 / Local HTTP API and MCP, with offline API docs.
- 第三方 Windows 前端可托管官方服务（v1.2.15 起）。 / Third-party Windows frontends can manage the official service (v1.2.15+).
- 从 GitHub Release 自动更新（v1.2.6 起）。 / Automatic updates from GitHub Releases (v1.2.6+).

## 兼容性 / Compatibility

- Windows 10 1903+ / Windows 11（x64）。
- 原生收发支持微信 x64 **4.2.1.11（推荐）、4.2.0.53、4.2.0.52、4.1.15.13、4.1.13.7** 的匹配构建。WeRC 检测核心文件并显示当前可用功能。 / Native messaging supports matching WeChat x64 builds of **4.2.1.11 (recommended), 4.2.0.53, 4.2.0.52, 4.1.15.13, and 4.1.13.7**. WeRC checks the core binary and shows available features.
- **4.2.1.11** 支持三项后台设置、仅自己可见的朋友圈发布及收藏下载。也支持点赞、取消赞、评论、回复和删除本人动态。 / **4.2.1.11** supports three background settings, private Moments publishing, and Favorites downloads. It also supports liking, unliking, commenting, replying, and deleting your own posts.
- 请自行安装并登录微信，再按首次启动引导连接。 / Install WeChat separately, sign in, and follow the first-run setup.
- 历史读取取决于本机保存的数据，无法保证完整。4.2.0.53 群引用的接收端跳转尚未确认。 / History depends on locally available data and may be incomplete. Recipient-side group quote navigation on 4.2.0.53 remains unverified.

## 源码 / Source

[从源码构建 / Build from source](docs/building.md) · [API 与 MCP / API and MCP](docs/bot-client.md)

源码公开。WeRC 原创部分采用 [MITNC 1.0](LICENSE)。helper 派生部分和其他第三方组件保留各自的许可证。 / Original WeRC code is source-available under [MITNC 1.0](LICENSE). Helper-derived code and other third-party components retain their own licenses.

[WeRC 许可 / WeRC license](LICENSE) · [第三方许可 / Third-party notices](licenses/THIRD-PARTY-NOTICES.md)
