# 管理界面逻辑与骨架

`src/main.ts` 只引入共用令牌与生成的字体。`src/App.svelte` 绑定登录态、导航和页面，`src/pages` 绑定各功能模型；替换外壳和组件时保留下列接口即可。模块放在 `src/lib`，除 `api.ts`、`app.ts` 外，文件后缀都是 `.svelte.ts`。同文件的工厂各自创建独立状态。

## 接口与状态

- `api.ts`：`createClient({ fetch?, onExpired? })` 返回 `Client`，方法与 `@bakablog/contract` 的 `routes` 同名。列表接收可选查询对象，新增接收输入对象，单项操作先传 ID，再传输入或修订 ID。`mediaFile(id, filename)` 和 `backupDownload()` 返回 `Blob`；`mediaUpload(file, { signal?, progress? })` 发送一个 `file`，浏览器传进度回调时使用同源 XHR，进度为 0 到 1。注入的 `fetch` 用于联调，不提供上传进度事件。
- 请求体和查询在发出前按契约校验，响应在客户端入口校验。异常为 `ApiError`，含 `status`、`code`、`message`、`fields`。未取得 HTTP 响应时状态为 0；本地校验与服务端字段错误都按字段路径取值，例如 `photos.0.mediaId`。`Feedback` 通过同名控件定位错误。
- `state`：`Task` 暴露 `busy/error/fields`，`run` 阻止重复提交，`latest` 只接纳最新读取。`Collection` 提供 `items/load()`；`PagedList` 另有 `filters/apply()/go(page)/page/pages/total/limit/offset`，提交筛选回到第一页，翻页沿用已提交条件。`Schedule` 接收回调与毫秒数，返回取消函数。
- `app.ts`：导出浏览器单例 `admin` 和 `api`。`admin` 模块的 `createAdmin(window, transport?)` 提供 `start/check/login/logout`、`auth/authenticated/password`、`route/version/go/click/pop/beforeUnload`、`badge` 和 `openEditor()`。根组件绑定 `popstate`、`beforeunload` 与同源链接点击，按 `version` 重新挂载页面。创建文章后替换当前地址，不重新挂载。受保护的请求返回 401 时跳到 `/login?next=…`，同页重新登录可恢复内存中的未保存文章；刷新或关闭标签页不会持久保留表单。

## 页面与动作

下表组件名均相对 `src/pages`，省略 `.svelte`。地址由 `admin` 模块的 `paths`、`editPath`、`revisionPath` 和 `match` 管理。服务端保留 `/api`、`/mcp` 和 `/media`，媒体库因此用 `/library`。

| 地址                                                       | 骨架                     | 模型和主要接口                                                                                                                                                         |
| ---------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/login`                                                   | Login                    | `admin.password`、`login()`；外壳负责会话检查与退出                                                                                                                    |
| `/`                                                        | Dashboard                | `operations.dashboard(api, admin.badge)`：`load()` 更新 `stats/badge/deploys/activity`                                                                                 |
| `/posts`、`/trash`                                         | Posts                    | `posts.posts(api, trash)`：`list` 按 `channel/status/tag/q` 筛选，`remove/restore/purge`                                                                               |
| `/posts/new`、`/posts/:id`                                 | PostEdit                 | `post-editor.postEditor`：`form/post/dirty/status/remote`、`save/resolve/publish/unpublish/schedule/inspect`                                                           |
| `/posts/:id/revisions`、`/posts/:id/revisions/:revisionId` | PostEdit                 | `listRevisions/view/restore`，`revisions` 只有摘要，`revision` 是完整版本，`restoredId` 标识恢复结果                                                                   |
| `/notes`                                                   | Notes                    | `catalog.notes(api)`：`list/edit/publish`、`addImage/removeImage/moveImage`                                                                                            |
| `/albums`                                                  | Albums                   | `catalog.albums(api)`：`list/edit/publish`、`addPhoto/removePhoto/movePhoto`                                                                                           |
| `/projects`、`/friends`、`/pages`                          | Projects、Friends、Pages | `catalog.projects/friends/pages`：`list/edit`，页内新建和编辑                                                                                                          |
| `/tags`                                                    | Tags                     | `catalog.tags(api)`：`list.items` 含数量，`form.from/to`、`rename()`、`updated`                                                                                        |
| `/library`                                                 | Media                    | `media.mediaLibrary(api)`：`list/inspect(id)/references/remove(id)`，`queue.enqueue(files)`、`items[].cancel()`、`clear/dispose`                                       |
| `/comments`                                                | Comments                 | `comments.comments(api, admin.badge)`：`owner/postId/list.filters.status`、`apply/go/selected/selectAll/moderate/startReply/reply/approve/remove/spamSource`、`result` |
| `/settings`                                                | SiteSettings             | `settings.siteSettings(api)`：`site`、`addLink/removeLink/analytics`                                                                                                   |
| `/settings/deploy`、`/guide`                               | DeploySettings、Guide    | `settings.deploySettings/writingGuide`，约定只提交 `conventions`                                                                                                       |
| `/tokens`                                                  | Tokens                   | `settings.tokens(api)`：`list/form/create/remove`，仅创建响应有 `secret`，关闭或卸载调用 `dismiss()`                                                                   |
| `/deploy`                                                  | Deploy                   | `operations.deployments(api, later?)`：`list/trigger/action/last`，卸载调用 `dispose()`                                                                                |
| `/activity`、`/backup`                                     | Activity、Backup         | `operations.activityLog(api)` 返回分页列表；`operations.backup(api, download?)` 提供 `task/download()`                                                                 |

### 绑定约定

- 文章组件初始化时从 `admin.openEditor()` 取 `{ model, load, close }`，在组件初始化阶段调用 `model.watch()`，挂载时调用 `load()`，卸载时调用 `close()`。`form` 会随加载和保存被替换，用 `model.form` 或 `$derived(model.form)` 绑定，不要只取一次。`src/components/Body.svelte` 是普通文本框，保留 `bind:value`、`name` 和 `locate(line)` 即可替换；`issues` 含可显示的 `label` 和从 1 开始的 `line`，全局提示为 `null`。
- `postEditor(api, initialId, created, later?)` 停顿 1 秒保存，`status` 为 `idle/pending/saving/failed/conflict`。在途修改合并到下一轮；冲突时 `resolve(false)` 接受远端，`resolve(true)` 明确保留本地表单，重新按差异保存。`needsConfirmation` 供路由拦截使用。定时发布的 `at` 和令牌到期时间用浏览器本地时间输入，提交为 UTC。
- 内容模型的 `edit` 提供 `id/form/action/edit(item)/reset()/save()/remove(id)`；`publish(id, visible)` 切换发布状态。站点的 `site`、部署设置、写作约定共用 `form/task/load()/save()/saved`。
- 留言的 `owner` 取 `all/guestbook/post`，指定文章时填写 `postId`。用模型的 `apply/go` 而非直接操作分页，以便重置选择。`remove(id)` 删单条，`remove()` 删除选择，均包含回复，显示 `result.count`，不要用选择数推断。`pendingCount(api)` 的 `count/load()` 由概览、导航和审核共用。
- `uploadQueue(upload, refresh)` 串行处理，单项有 `status/progress/media/error/cancel()`，离开媒体页时 `dispose()` 取消在途及排队项。媒体引用目前用媒体 ID 填写，不依赖正文编辑器。

## 契约边界

- 文章没有条件写入。保存和发布等操作前重新读取文章对照基线，可以发现相同时间戳下的变化，但无法排除读写之间的竞争。彻底解决需要服务端原子检查版本。`previousSlugs` 由服务端在已发布过的文章改地址时维护，不能手填。已发布内容自动保存会更新公开版本，可能触发自动部署，没有并行草稿。
- 部署记录是钩子的调用结果，不代表平台构建完成。手动触发请求期间每 2 秒刷新记录，结束再刷新一次。媒体引用接口不列具体历史修订，删除冲突时保留服务端原因。留言支持全部、留言板或一篇文章，不能只列全部文章留言；缺少待审来源时由服务端报错。
- 读者投稿和预检属于公开路由，只在客户端与联调覆盖，不是后台操作入口。浏览器真实跨域预检由浏览器发起。管理界面不加载第三方脚本或字体。

## 验证

从仓库根运行 `pnpm exec biome check apps/cms/admin` 和 `pnpm --filter @bakablog/cms-admin` 后接 `typecheck`、`test`、`build`。开发和构建会生成字体，也可单独运行 `fonts`。`src/tests/integration.test.ts` 通过 `createApp`、内存 SQLite 和临时媒体目录跑完整路由表，模拟浏览器的 Cookie 与来源头；外部部署钩子用假响应，不触发真实部署。
