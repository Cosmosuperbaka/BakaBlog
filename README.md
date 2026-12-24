<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.svg"><img src=".github/assets/banner-light.svg" alt="BakaBlog，生活与代码的随笔集：纯静态的前台、自己的后台、给 Agent 的入口" width="100%"></picture>
</p>

<p align="center">
  <a href="https://astro.build"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/stack/astro-dark.svg"><img src=".github/assets/stack/astro-light.svg" alt="Astro"></picture></a>
  <a href="https://svelte.dev"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/stack/svelte-dark.svg"><img src=".github/assets/stack/svelte-light.svg" alt="Svelte"></picture></a>
  <a href="https://www.typescriptlang.org"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/stack/typescript-dark.svg"><img src=".github/assets/stack/typescript-light.svg" alt="TypeScript"></picture></a>
  <a href="https://nodejs.org"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/stack/node-dark.svg"><img src=".github/assets/stack/node-light.svg" alt="Node.js"></picture></a>
  <a href="https://hono.dev"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/stack/hono-dark.svg"><img src=".github/assets/stack/hono-light.svg" alt="Hono"></picture></a>
  <a href="https://www.sqlite.org"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/stack/sqlite-dark.svg"><img src=".github/assets/stack/sqlite-light.svg" alt="SQLite"></picture></a>
  <a href="https://zod.dev"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/stack/zod-dark.svg"><img src=".github/assets/stack/zod-light.svg" alt="Zod"></picture></a>
  <a href="https://modelcontextprotocol.io"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/stack/mcp-dark.svg"><img src=".github/assets/stack/mcp-light.svg" alt="MCP"></picture></a>
  <a href="https://www.docker.com"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/stack/docker-dark.svg"><img src=".github/assets/stack/docker-light.svg" alt="Docker"></picture></a>
</p>

<p align="center">
  <a href="#跑起来">跑起来</a> ·
  <a href="docs/deploy.md">部署</a> ·
  <a href="#让-agent-发文章">让 Agent 发文章</a> ·
  <a href="CONTRIBUTING.md">参与贡献</a> ·
  <a href="#english">English</a>
</p>

一个人的博客，生活和技术都写。整个站是一份印在暖白纸上的刊物：墨字、细线、一种朱红，没有卡片和阴影，最显眼的东西永远是字本身。程序是从头写的，可以拿去自己用。

<table>
  <tr>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/home-dark.webp"><img src=".github/assets/home-light.webp" alt="首页：大字站名，最新一篇和按序号排的近期文章" width="100%"></picture></td>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/post-dark.webp"><img src=".github/assets/post-light.webp" alt="文章页：居中的题名、朱红的首字下沉、带顶栏的代码块" width="100%"></picture></td>
  </tr>
  <tr>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/editor-dark.webp"><img src=".github/assets/editor-light.webp" alt="后台的编辑器：左边目录，中间是和前台一样的正文，右边是分类、标签、地址与摘要" width="100%"></picture></td>
    <td width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/visits-dark.webp"><img src=".github/assets/visits-light.webp" alt="后台的访问页：打开、访客、停留、读到底四个大数字，下面是三十天的走势和文章排行" width="100%"></picture></td>
  </tr>
</table>

## 内容怎么走

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/assets/flow-dark.svg"><img src=".github/assets/flow-light.svg" alt="写：在后台里写，或让 Agent 写好草稿。存：CMS 留下每次修订，检查写法，按时发布。建：拉一份内容和图片，生成全部静态页面。读：读者打开就能看，CMS 停了也不影响。留言、友链申请和访问数再回到 CMS" width="100%"></picture>

## 里面有什么

**读的时候**

- 每一段都逐行排过：整段一起断行，标点收紧，中西文之间留缝，长词断开。这部分是独立的排版引擎 [paizi](https://github.com/Cosmosuperbaka/paizi)。
- 代码高亮、公式、流程图、脚注、提示块、注音、大图和组图，都在构建时画好，打开就是成品。
- 换页时题名从列表滑进正文，昼夜从开关处翻面。系统设了减少动态效果，就全部停下。
- 字体按每一页的用字裁切，只下载用得到的字。
- 全文搜索在浏览器里完成。另有留言、友链申请、RSS，每篇自动生成分享图。

**写的时候**

- 编辑器里看到的就是发出去的样子，也可以切到 Markdown 源码。
- 发布前逐行检查：没配对的标记、不认识的指令、没有注释的脚注、画不出来的图表。
- 每次修改都留底，能对比，能恢复；两处同时改同一篇，会让你挑着合并。
- 定时发布、改地址自动跳转、回收站、图片用在哪里、整站备份。
- 访问统计是自己写的，在后台里看：哪篇有人读、从哪来、读到多深。不给读者发 Cookie，也不接第三方。

**交给 Agent**

- CMS 带一个 MCP 端点。Agent 拿着令牌，就能查旧文章、传图、写草稿、改稿、发布。
- 令牌的权限可以只给到「写草稿」，发不发由你定。

## 跑起来

需要 Node 24 以上与 pnpm。

```sh
pnpm install
pnpm dev:site        # 只看前台：没配 CMS 时用仓库里的示例内容
```

要连同 CMS 一起跑：

1. 生成管理员密码的哈希，密码至少 12 个字符：`pnpm --filter @bakablog/cms-server exec node src/cli/hash-password.ts`
2. 照 [`apps/cms/server/.env.example`](apps/cms/server/.env.example) 写一份 `.env.local`，填入哈希。
3. 用 `pnpm --filter @bakablog/cms-admin build` 构建管理界面，再用 `pnpm dev:cms` 启动服务端，浏览器打开服务端地址登录。
4. 想先有点内容，在后台建一个带「读取内容」「写草稿」「发布内容」「上传媒体」权限的令牌，到 `apps/site` 下带着 `CMS_URL` 与 `CMS_TOKEN` 运行 `pnpm seed`，把示例内容导进去。

放到服务器上，见[部署](docs/deploy.md)。

## 让 Agent 发文章

1. 在后台「设置」里的「令牌与 MCP」新建令牌。只勾「读取内容」和「写草稿」时，Agent 交上来的是草稿，由你发布；要它配图就再勾「上传媒体」，勾上「发布内容」则能直接上线。
2. 创建后页面会给出一段 MCP 客户端配置，复制进 Agent 的配置即可。令牌只显示这一次。
3. 之后对 Agent 说「把这篇发到博客」就行。

## 目录

| 目录                | 里面是什么                                           |
| ------------------- | ---------------------------------------------------- |
| `apps/site`         | 前台，用 Astro 生成静态页面                          |
| `apps/cms/server`   | CMS 服务端：接口、SQLite 数据库、图片、MCP、部署钩子 |
| `apps/cms/admin`    | 管理界面，用 Svelte 写，由服务端托管                 |
| `apps/e2e`          | 流程测试：起一套真的 CMS 和前台，在浏览器里走一遍    |
| `packages/contract` | 前后台和 MCP 共用的数据定义                          |
| `packages/markdown` | 正文的渲染、写法说明与发布前检查                     |
| `packages/design`   | 视觉规范、设计令牌、正文样式与字体                   |

想改哪里先读什么，写在 [AGENTS.md](AGENTS.md) 里；视觉的方向与理由，写在 [DESIGN.md](packages/design/DESIGN.md) 里。

## English

BakaBlog is a personal blog about life and code, together with the software behind it: a fully static site that reads like a printed journal, a small self-hosted CMS (Node, SQLite, Svelte) with revisions, checks before publishing, comment moderation and built-in visit statistics, and an MCP endpoint that lets an agent upload pictures and write or publish posts with a scoped token. Paragraphs are typeset line by line by [paizi](https://github.com/Cosmosuperbaka/paizi). The interface and docs are in Chinese.

## 许可

代码以 [AGPL-3.0](LICENSE) 开放；站点上的文章与图片不在其中，以页脚的说明为准。字体是思源宋体、Fraunces 与 Courier Prime，各自按 OFL 授权。
