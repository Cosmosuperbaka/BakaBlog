# 安全策略

## 报告漏洞

请不要在公开的 Issue、留言或其他公开渠道披露安全问题。

请通过 GitHub 的[私密漏洞报告](https://github.com/Cosmosuperbaka/BakaBlog/security/advisories/new)提交，写清影响范围、复现步骤和你认为的严重程度。

这是个人维护的项目，通常会在一周内回复确认收到，处理进展会在这份私密报告里同步。

## 范围

- 本仓库的前台、CMS 服务端、管理界面和 MCP 接入。
- 例如绕过登录或令牌权限、读到草稿和未审核的留言、借留言或访问上报注入内容、让部署钩子请求到不该去的地址。

普通的 Bug 请走[公开的 Issue](https://github.com/Cosmosuperbaka/BakaBlog/issues/new/choose)。

## 测试时请注意

- 只用自己搭的实例验证，不要拿线上的站点试，也不要读取别人的数据。
- 不要做压力测试或自动化扫描。
- 项目没有漏洞赏金。

只维护 `master` 分支的最新版本。
