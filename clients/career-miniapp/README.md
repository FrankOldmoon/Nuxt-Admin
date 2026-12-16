# Career Miniapp (uni-app x)

AI Career Assessment 微信小程序客户端（uni-app x / Vapor，编译目标 `mp-weixin`）。

## 功能

- 5 个 Tab：首页、测评、AI 探索、成长报告、我的（含 Tab 图标）
- 游客直接浏览主界面；「我的」页点击微信登录
- 测评中心 / 测评详情 / 问卷作答（自动保存 + 断点续测）
- AI 深度访谈聊天页（暂停/继续/完成证据）
- 报告详情（异步轮询）、报告分享与公开分享页
- 行动计划、职业探索、个人档案与隐私/监护人授权

## 目录

```text
App.uvue / main.uts / pages.json / manifest.json
pages/      页面
utils/      api.uts（请求与登录）、config.uts（后台地址）
static/     图标与 Tab 图标
```

## 配置

- 后台地址默认：`https://api.oldmoon.cn/aicareer`（见 `utils/config.uts`，本地调试可临时改为 `http://localhost:3000`）
- 微信小程序 AppID 在 `manifest.json` 的 `mp-weixin.appid` 配置，需与后台 `configs` 中 `wx.appid` / `wx.secret` 保持一致
- 正式发布前在微信公众平台将 `api.oldmoon.cn` 加入 request 合法域名

## 运行

使用 HBuilderX / HBuilderV 打开本目录，运行到微信开发者工具（`mp-weixin`）。
