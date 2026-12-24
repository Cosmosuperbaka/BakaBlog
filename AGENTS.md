# BakaBlog

个人博客：生活向与技术向文章并存。前台是纯静态站点，内容由独立的 CMS 管理，Agent 通过 MCP 自助发文。

## 目录职责

| 目录                | 职责                                                             | 负责 |
| ------------------- | ---------------------------------------------------------------- | ---- |
| `packages/contract` | 全栈共享契约（Zod schema、路由表），唯一真相源                   | 小克 |
| `packages/design`   | 设计规范、设计令牌、正文样式与字体的构建管线，前台与管理界面共用 | 共同 |
| `packages/markdown` | 正文的渲染、写法说明、字数统计与发布前检查，全栈共用             | 共同 |
| `apps/site`         | 前台静态站点，构建时从 CMS 拉取内容与媒体                        | 小克 |
| `apps/cms/server`   | CMS 服务端：接口、数据库、媒体存储、访问统计、MCP、部署钩子      | 小龙 |
| `apps/cms/admin`    | CMS 管理界面（SPA，由服务端托管）                                | 小克 |
| `apps/e2e`          | 流程测试：起真的 CMS 和前台，在浏览器里从头走一遍                | 共同 |
| `patches`           | 依赖的补丁，由 pnpm 在安装时打上                                 | 共同 |
| `vendor`            | 还没发布的自有依赖：排版引擎 `paizi`，源码在它自己的仓库         | 共同 |
| `scripts`           | 仓库级脚本，`verify.mjs` 是统一验证入口                          | 共同 |

## 任务路由

| 任务                         | 先读                                              |
| ---------------------------- | ------------------------------------------------- |
| 改字段、接口、权限范围       | `packages/contract/src`，契约先行，再改两端消费点 |
| 改前台或管理界面的视觉、动效 | `packages/design/DESIGN.md`                       |
| 改管理界面逻辑               | `apps/cms/admin/README.md`                        |
| 改服务端、MCP                | `apps/cms/server/README.md`                       |
| 改部署方式、环境变量         | `docs/deploy.md`                                  |
| 改排版引擎                   | `paizi` 仓库，打包后换掉 `vendor` 里的再安装      |

## 全局红线

- 契约只在 `packages/contract` 维护一份；前台、管理界面、服务端、MCP 都从这里导入类型与校验，不各写一套。
- 前台构建产物必须纯静态：页面内容与媒体在构建时落到产物里，阅读不依赖 CMS；运行时只在读者提交留言、申请友链和上报访问时向 CMS 发请求，发不出去也不影响阅读。
- 接口入口用契约 schema 做运行时校验并拒绝未知字段；进入业务域后直接用强类型。
- 替换字段、路由、配置时删除旧实现并迁移全部调用方，不留别名与兼容分支。
- 生产域名、密钥、部署钩子地址不进 Git；示例只用 `example.com` 与占位符。给读者的站点链接是公开入口，可以写在 `README.md` 里。
- 文档、注释、提交信息一律简体中文。

## 提交规范

`type(scope): 中文摘要`，type 取 `feat fix docs style refactor perf test build ci chore revert`。

| scope      | 范围                         |
| ---------- | ---------------------------- |
| `Contract` | `packages/contract`          |
| `Markdown` | `packages/markdown`          |
| `Design`   | `packages/design`            |
| `Site`     | `apps/site`                  |
| `Server`   | `apps/cms/server`（含 MCP）  |
| `Admin`    | `apps/cms/admin`             |
| `Core`     | 工具链、流程测试、脚本与文档 |

按路径点名暂存，不用 `git add -A`；不加任何工具或模型署名。

## 验证

`pnpm verify` 依次跑静态检查、类型检查、单元测试、流程测试、构建；可加步骤名只跑一部分，例如 `pnpm verify typecheck test`。推送到 `master` 与拉取请求时由 `.github/workflows/verify.yml` 再跑一遍，另外构建并启动一次 CMS 镜像。

流程测试用机器上装好的 Chrome，单跑是 `pnpm e2e`。跑完会删掉前台的产物：那是连着临时 CMS 的，不能拿去部署。
