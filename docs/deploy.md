# 部署

前台和 CMS 分开放：前台是纯静态文件，放到任何静态托管上；CMS 是一个 Node 服务，放在自己的服务器上。先部署 CMS，前台构建时要从它那里拉内容。

## CMS

### 用镜像

在仓库根目录构建：

```sh
docker build --file apps/cms/Dockerfile --tag bakablog-cms .
```

容器监听 3000 端口，数据库和图片都在 `/var/lib/bakablog`。在服务器上找个目录放 `compose.yaml`：

```yaml
services:
  cms:
    image: bakablog-cms
    restart: unless-stopped
    env_file:
      - path: cms.env
        format: raw # 按原样读，JSON 里的引号不会被去掉
    ports:
      - "127.0.0.1:3000:3000"
    volumes:
      - ./data:/var/lib/bakablog
```

旁边建好 `data` 目录，让编号 1000 的用户能写；以后备份，就备份整个目录。接着生成后台密码的哈希：

```sh
docker run --rm -it bakablog-cms node apps/cms/server/src/cli/hash-password.ts
```

把它和[下面说的变量](#环境变量)一起写进 `cms.env`，运行 `docker compose up -d` 就起来了。

### 反向代理

外面要有一层 HTTPS。以 Nginx 为例：

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    client_max_body_size 20m;
}
```

只有这一层时，`CMS_TRUSTED_PROXY_HOPS` 填 1。`X-Forwarded-For` 要像这样写成实际连过来的地址，不要相信对方自己带的。

### 和前台共用一个域名

后台可以不单独占一个域名，放到前台的域名下面，例如 `https://www.example.com/cms`。把 `CMS_URL` 写成这个地址，让 `/cms` 和 `/cms/` 开头的请求原样转给 CMS，路径不要去掉，其余的归前台：

```nginx
location ~ ^/cms(/|$) {
    proxy_pass http://127.0.0.1:3000;
    # 其余几行同上
}
```

前台放在 CDN 或边缘平台上时，在那边按同样的路径分流，让后台的请求回源。注意平台有没有缓存这些响应，有没有删掉 `Set-Cookie`；删掉了就登录不上。平台自己也可能往页面里加 Cookie 或采集脚本，前台写明了不用 Cookie，除了后台的路径都要去掉。

共用域名以后，前台页面里的脚本用得上你在后台的登录状态，所以不要往前台里加第三方的脚本。

### 环境变量

全部变量见 [`apps/cms/server/.env.example`](../apps/cms/server/.env.example)，约束与取舍见[服务端说明](../apps/cms/server/README.md)。要点：

- `CMS_URL` 填浏览器里打开后台用的那个 HTTPS 地址，和前台共用域名时带上路径。
- `CMS_PASSWORD_HASH` 填上面生成的哈希，密码至少 12 个字符。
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

   后台也在这个域名下的，不要绑定整个域名：先加一条指向 CMS 服务器的记录，再给项目加一条函数路由，把后台的路径排除在外，没有命中的请求就会回源：

   ```text
   (http.host eq "www.example.com" and http.request.uri.path ne "/cms" and (not starts_with(http.request.uri.path, "/cms/")))
   ```

4. 让 CMS 发布以后来触发：在 GitHub 新建一枚 fine-grained token，只选这个仓库，只给 Actions 的读写权限。然后配置 CMS：

   ```sh
   CMS_DEPLOY_HOOK_ORIGINS=https://api.github.com
   CMS_DEPLOY_HOOK_TOKEN=<刚建的令牌>
   CMS_DEPLOY_HOOK_BODY={"ref":"master"}
   ```

   后台「部署」页的钩子地址填 `https://api.github.com/repos/<账号>/<仓库>/actions/workflows/deploy.yml/dispatches`。

ESA Pages 给每个项目的文件数设了上限，快到的时候部署日志里会有提醒。
