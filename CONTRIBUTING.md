# 参与贡献

这是一个人的博客，也是一套可以拿去自己用的博客程序。读者和开发者都能帮上忙。

## 读者

页面打不开、字看不清、图片不显示，提一个[问题报告](https://github.com/Cosmosuperbaka/BakaBlog/issues/new?template=bug_report.yml)，写清是哪一页、用的什么设备就够了。想聊文章内容，直接在文章下面留言。

## 开发者

### 环境

按 [README](README.md#跑起来) 跑起来。需要 Node 24 以上，pnpm 的版本写在根目录的 `package.json` 里，流程测试用机器上装好的 Chrome。

### 常用命令

在仓库根目录执行：

| 命令             | 作用                                                       |
| ---------------- | ---------------------------------------------------------- |
| `pnpm dev:site`  | 只看前台，没配 CMS 时用仓库里的示例内容                    |
| `pnpm dev:cms`   | 启动 CMS 服务端                                            |
| `pnpm dev:admin` | 启动管理界面                                               |
| `pnpm verify`    | 静态检查、类型、单元测试、流程测试、构建；后面可以加步骤名 |
| `pnpm e2e`       | 起一套真的 CMS 和前台，在浏览器里从头走一遍                |

### 提交前

1. 改字段、接口或权限，先改 `packages/contract`，再改两端。哪类改动先读什么，见 [AGENTS.md](AGENTS.md#任务路由)。
2. 改界面先读 [DESIGN.md](packages/design/DESIGN.md)，在真实页面里看过日夜两种颜色和手机宽度。
3. 修问题时附一条修复前会失败的测试。
4. 提交信息的格式是 `type(scope): 中文摘要`，scope 见 [AGENTS.md](AGENTS.md#提交规范)。
5. 排版本身的问题（断行、标点、间距）请提到排版引擎 [paizi](https://github.com/Cosmosuperbaka/paizi)。

### 不接受的改动

- 让读文章依赖 CMS 在线。
- 把生产地址、密钥或真实账号写进仓库。
- 保留旧字段、旧路由的兼容分支。

参与本项目即表示你同意遵守[行为准则](CODE_OF_CONDUCT.md)，贡献内容按 [AGPL-3.0](LICENSE) 授权。
