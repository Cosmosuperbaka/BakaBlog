# 部署

前台和 CMS 分开放：前台是纯静态文件，放到任何静态托管上；CMS 是一个 Node 服务，放在自己的服务器上。先部署 CMS，前台构建时要从它那里拉内容。

## CMS

### 用镜像

在仓库根目录构建：

```sh
docker build --file apps/cms/Dockerfile --tag bakablog-cms .
```

容器监听 3000 端口，数据库和图片都放在 `/var/lib/bakablog`，要挂到持久的卷上，一起备份。

### 环境变量

全部变量见 [`apps/cms/server/.env.example`](../apps/cms/server/.env.example)，约束与取舍见[服务端说明](../apps/cms/server/README.md)。要点：

- 必须走 HTTPS。`CMS_ORIGIN` 填浏览器里访问后台的那个地址，反向代理要原样转发 `Origin`。
- 密码的哈希用 `apps/cms/server/src/cli/hash-password.ts` 生成，密码至少 12 个字符。
- 部署钩子的来源要先写进 `CMS_DEPLOY_HOOK_ORIGINS`，之后才能在后台填钩子地址。
- 要收读者的留言、友链申请和访问数，就配上 `CMS_READER_ORIGIN`（和前台的 `SITE_URL` 是同一个来源）、`CMS_COMMENT_HASH_KEY` 与 `CMS_TRUSTED_PROXY_HOPS`，前台下次构建时自己接上。

## 前台

构建命令是 `pnpm --filter @bakablog/site build`，产物在 `apps/site/dist`。构建环境里配三个变量：

| 变量        | 用途                                                 |
| ----------- | ---------------------------------------------------- |
| `SITE_URL`  | 前台的正式地址，用于规范链接、站点地图、RSS 和分享图 |
| `CMS_URL`   | CMS 的地址                                           |
| `CMS_TOKEN` | 只带「构建前台」权限的令牌，读不到草稿               |

没有对应的页面时，托管平台要返回产物里的 `404.html`。

## 发布以后自动更新

托管平台给了构建钩子的，把地址填进后台「设置」里的「部署」页，打开「自动构建」，之后发布文章前台就会自己更新。不打开的话，改完以后按侧栏的「重新构建前台」。

钩子要带令牌或参数才肯构建的，再配上 `CMS_DEPLOY_HOOK_TOKEN` 与 `CMS_DEPLOY_HOOK_BODY`。

## 放到阿里云 ESA Pages

[部署工作流](../.github/workflows/deploy.yml)已经写好：文章或程序有改动时，在 GitHub Actions 里构建，再发到 ESA Pages。没配置时它会跳过，不影响别的。

1. 在阿里云 RAM 控制台新建一个只用来发布的用户，创建 AccessKey，给它这份自定义权限：

   ```json
   {
   	"Version": "1",
   	"Statement": [
   		{
   			"Effect": "Allow",
   			"Action": [
   				"esa:GetRoutine",
   				"esa:CreateRoutine",
   				"esa:ListRoutineCodeVersions",
   				"esa:GetRoutineCodeVersionInfo",
   				"esa:CreateRoutineWithAssetsCodeVersion",
   				"esa:CreateRoutineCodeDeployment",
   				"esa:DeleteRoutineCodeVersion"
   			],
   			"Resource": "*"
   		}
   	]
   }
   ```

2. 在 GitHub 仓库的设置里新建环境 `production`，只允许 `master` 分支使用，填上三个机密：`ESA_ACCESS_KEY_ID`、`ESA_ACCESS_KEY_SECRET` 和上面说的 `CMS_TOKEN`。再在仓库的变量里填 `SITE_URL`、`CMS_URL`，以及 `ESA_PROJECT`：它是 Pages 项目的名字，平台上没有时会自动新建。
3. 到 Actions 页手动跑一次「部署前台」。成功后在 ESA 控制台给这个项目绑定域名，按提示加上解析。
4. 让 CMS 发布以后来触发：在 GitHub 新建一枚 fine-grained token，只选这个仓库，只给 Actions 的读写权限。然后配置 CMS：

   ```sh
   CMS_DEPLOY_HOOK_ORIGINS=https://api.github.com
   CMS_DEPLOY_HOOK_TOKEN=<刚建的令牌>
   CMS_DEPLOY_HOOK_BODY={"ref":"master"}
   ```

   后台「部署」页的钩子地址填 `https://api.github.com/repos/<账号>/<仓库>/actions/workflows/deploy.yml/dispatches`。

ESA Pages 给每个项目的文件数设了上限，快到的时候部署日志里会有提醒。
