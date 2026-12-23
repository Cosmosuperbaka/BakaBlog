# BakaBlog

个人博客，生活向与技术向文章并存。由三部分组成：

- **前台**（`apps/site`）：纯静态站点。构建时从 CMS 拉一份内容快照和图片，产物不依赖 CMS 在线，可以放到任何静态托管上。
- **CMS**（`apps/cms`）：一个 Node 服务，带数据库、媒体存储和同源托管的管理界面，用来写文章、审留言与友链申请、管图片。
- **MCP**：CMS 上的一个端点，Agent 拿着令牌就能传图、写草稿、发布。

内容的流向是单向的：在 CMS 里写（或让 Agent 通过 MCP 写）→ 发布 → CMS 通知托管平台重建前台 → 前台拉快照、生成静态页面。

## 本机跑起来

需要 Node 与 pnpm，版本要求见根目录的 `package.json`。

```sh
pnpm install
pnpm dev:site        # 只看前台：没配 CMS 时用仓库里的示例内容
```

要连同 CMS 一起跑：

1. 生成管理员密码的哈希：`pnpm --filter @bakablog/cms-server exec node src/cli/hash-password.ts`，密码至少 12 个字符。
2. 照 `apps/cms/server/.env.example` 写一份 `.env.local`，填入哈希。
3. `pnpm --filter @bakablog/cms-admin build` 构建管理界面，再启动服务端，浏览器打开服务端地址登录。
4. 想先有点内容，可以在管理界面建一个带「读取内容」「写草稿」「发布内容」「上传媒体」权限的令牌，然后在 `apps/site` 下带着 `CMS_URL` 与 `CMS_TOKEN` 运行 `pnpm seed`，把示例内容导进去。

## 部署

### CMS

服务端的环境变量见 `apps/cms/server/.env.example`，约束与取舍见 `apps/cms/server/README.md`。要点：

- 必须走 HTTPS，`CMS_ORIGIN` 填浏览器里访问后台的那个来源，反向代理要原样转发 `Origin`。
- 数据目录里有 SQLite 数据库和媒体文件，要一起持久化、一起备份。
- 部署钩子的来源要先写进 `CMS_DEPLOY_HOOK_ORIGINS`，之后才能在管理界面里填钩子地址。
- 要收读者的留言和友链申请，就配上 `CMS_READER_ORIGIN`（要和前台的 `SITE_URL` 是同一个来源）、`CMS_COMMENT_HASH_KEY` 与 `CMS_TRUSTED_PROXY_HOPS`，前台下次构建时自己接上。

### 前台

放到任意支持构建钩子的静态托管平台，构建命令是 `pnpm --filter @bakablog/site build`，产物在 `apps/site/dist`。构建环境里配三个变量：

| 变量        | 用途                                                 |
| ----------- | ---------------------------------------------------- |
| `SITE_URL`  | 前台的正式地址，用于规范链接、站点地图、RSS 和分享图 |
| `CMS_URL`   | CMS 的地址                                           |
| `CMS_TOKEN` | 只带「构建前台」权限的令牌，读不到草稿               |

把托管平台给的构建钩子填进管理界面「设置」里的「部署」页，打开「自动构建」，之后发布文章前台就会自己更新；不打开的话，改完后按侧栏的「重新构建前台」。

## 让 Agent 发文章

1. 在管理界面「设置」里的「令牌与 MCP」新建令牌。只勾「读取内容」和「写草稿」时，Agent 交上来的是草稿，由你发布；要它配图就再勾「上传媒体」，勾上「发布内容」则能直接上线。
2. 创建后页面会给出一段 MCP 客户端配置，复制进 Agent 的配置即可。令牌只显示这一次。
3. 之后对 Agent 说「把这篇发到博客」就行。它能用的工具取决于令牌的权限范围。

## 开发

目录职责、提交规范与红线见 `AGENTS.md`，视觉与动效的约束见 `packages/design/DESIGN.md`。提交前跑 `pnpm verify`。
