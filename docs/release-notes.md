# WeRC v1.3.0

适用于 Windows 10 1903 及以上和 Windows 11 x64。微信需自行安装并登录。应用密码默认关闭，Bot 接入可选。

For Windows 10 version 1903 or later and Windows 11 on x64. Install and sign in to WeChat separately. The app password is off by default. Bot access is optional.

## 桌面与会话 / Desktop and conversations

- 重做桌面导航和首次设置。按 `Ctrl+K` 查找功能，按 `Alt+←` 或 `Alt+→` 切换最近访问的页面。支持浅色、深色、跟随系统和减少动画。 / The new navigation and setup guide include `Ctrl+K` for finding features and `Alt+Left` or `Alt+Right` for page history. Choose a light, dark or system theme and adjust motion.
- 在微信会话、实时新消息和离线归档之间切换。实时视图支持搜索最近 100 条记录、按会话筛选、定位通知和返回最新消息。群作者和提醒只使用微信记录中可核验的证据。 / Switch between local WeChat conversations, recent arrivals and imported snapshots. Search the latest 100 saved observations, filter by conversation and jump between a notification and the latest messages. Group authors and mentions require verified WeChat records.
- 资料库支持按标题、正文、标签和来源筛选。音频可以在本机预听、转写和分析。能力页可按状态查看当前组件的限制。 / Filter library items by title, text, tags and source. Preview, transcribe and analyze audio locally. Filter capabilities by status to check component requirements.

## 发送与授权 / Sending and access

- 按收件人分别暂存文字，保存草稿后核对预览再批准。任务记录区分排队、提交、服务器接受与接收端确认。批准响应丢失时先核对原任务，结果未知不会自动重发。 / Text is kept separately for each recipient. Save, review and approve a draft once. The queue distinguishes queued, submitting, server-accepted and recipient-confirmed states. If a response is lost, check the existing task. Unknown results never trigger automatic resending.
- Bot 接入页集中显示服务、权限和令牌。复制配置遇到剪贴板限制时，可以手动复制。已签发令牌的权限、有效期和 API 协议保持不变。 / Manage the HTTP service, permissions and tokens on one page. Manual copying is available if clipboard access fails. Existing token scopes, expiration dates and API contracts are unchanged.

## 兼容与更新 / Compatibility and updates

- 支持微信 4.2.1.11（推荐）、4.2.0.53、4.2.0.52、4.1.15.13 和 4.1.13.7 的匹配 x64 构建。4.1.15.9 可识别，未开放原生收发。微信设置限匹配的 4.2.1.11、4.2.0.53、4.2.0.52 和原版 4.1.15.13。 / Native messaging requires a matching x64 build of WeChat 4.2.1.11 (recommended), 4.2.0.53, 4.2.0.52, 4.1.15.13 or 4.1.13.7. Version 4.1.15.9 is detection-only. Settings require a matching 4.2 build listed above or the original 4.1.15.13 build.
- 历史资料受本机缓存和分片范围限制。部分媒体送达后仍可能显示未知。资金和好友状态请回到微信确认。 / Available history depends on local caches and selected database files. Media delivery can remain unknown. Verify payments and friend requests in WeChat.
- v1.2.5 及更早版本需先手动升级。便携版请保留独立的资料目录，只替换程序目录。 / Versions through v1.2.5 require a manual update first. For portable installations, keep the data directory separate and replace only the app directory.
- 仅限非商业用途。分发时请保留 `licenses` 与 `open-source-components`。 / Non-commercial use only. Keep the `licenses` and `open-source-components` directories when redistributing.

[使用说明 / User guide](https://github.com/RulerCor/WeRC/blob/v1.3.0/docs/usage.md) · [Bot 与 MCP / Bot and MCP](https://github.com/RulerCor/WeRC/blob/v1.3.0/docs/bot-client.md)

离线说明见程序目录中的 `usage.md`、`API接口文档.html` 与 `bot-client.md`。 / The app directory includes these offline manuals.
