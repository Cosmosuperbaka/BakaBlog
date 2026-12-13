# 管理界面逻辑与骨架

`src/main.ts` 只引入共用令牌与生成的字体。`src/App.svelte` 绑定登录态、导航和页面，`src/pages` 绑定各功能模型；替换外壳和组件时保留下列接口即可。模块放在 `src/lib`，除 `api.ts`、`app.ts`、`post-backup.ts` 外，文件后缀都是 `.svelte.ts`。同文件的工厂各自创建独立状态。

## 接口与状态

管理界面启动和登录成功后都会查询会话。侧栏从 `admin.readerOrigin` 读取服务端配置的前台地址，值为 `null` 时隐藏「前台」链接。退出或会话失效时清空地址。管理界面构建时无需配置前台地址。

- `api.ts`：`createClient({ fetch?, onExpired? })` 返回 `Client`，方法与 `@bakablog/contract` 的 `routes` 同名。列表接收可选查询对象，新增接收输入对象，单项操作先传 ID，再传输入或修订 ID。`mediaFile(id, filename)` 和 `backupDownload()` 返回 `Blob`；`mediaUpload(file, { signal?, progress? })` 发送一个 `file`，浏览器传进度回调时使用同源 XHR，进度为 0 到 1。注入的 `fetch` 用于联调，不提供上传进度事件。
- 请求体和查询在发出前按契约校验，响应在客户端入口校验。异常为 `ApiError`，含 `status`、`code`、`message`、`fields`，文章序号冲突时另有 `version`。未取得 HTTP 响应时状态为 0；本地校验与服务端字段错误都按字段路径取值，例如 `photos.0.mediaId`。`Feedback` 通过同名控件定位错误。
- `state`：`Task` 暴露 `busy/error/fields`，`run` 阻止重复提交，`latest` 只接纳最新读取。`Collection` 提供 `items/load()`；`PagedList` 另有 `filters/apply()/go(page)/page/pages/total/limit/offset`，提交筛选回到第一页，翻页沿用已提交条件。`Schedule` 接收回调与毫秒数，返回取消函数。
- `app.ts`：导出浏览器单例 `admin` 和 `api`。`admin` 模块的 `createAdmin(window, transport?)` 提供 `start/check/login/logout`、`auth/authenticated/password`、`route/version/go/click/pop/beforeUnload`、`badge` 和 `openEditor()`。根组件绑定 `popstate`、`beforeunload` 与同源链接点击，按 `version` 重新挂载页面。创建文章后替换当前地址，不重新挂载。受保护的请求返回 401 时跳到 `/login?next=…`，同页重新登录可恢复内存中的未保存文章；刷新或关闭标签页后，可以从本机恢复已发布文章的修改和进入冲突时写下的副本。

## 页面与动作

下表组件名均相对 `src/pages`，省略 `.svelte`。地址由 `admin` 模块的 `paths`、`editPath`、`revisionPath` 和 `match` 管理。服务端保留 `/api`、`/mcp` 和 `/media`，媒体库因此用 `/library`。

| 地址                                                       | 骨架                     | 模型和主要接口                                                                                                                                                                                |
| ---------------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/login`                                                   | Login                    | `admin.password`、`login()`；外壳负责会话检查与退出                                                                                                                                           |
| `/`                                                        | Dashboard                | `operations.dashboard(api, admin.badge)`：`load()` 更新 `stats/badge/deploys/activity`                                                                                                        |
| `/posts`、`/trash`                                         | Posts                    | `posts.posts(api, trash)`：`list` 按 `channel/status/tag/q` 筛选，`remove/restore/purge`                                                                                                      |
| `/posts/new`、`/posts/:id`                                 | PostEdit                 | `post-editor.postEditor`：`form/post/dirty/status/remote/conflictFields/backups`、`save/updatePublished/resolve/publish/unpublish/schedule/inspect`                                           |
| `/posts/:id/revisions`、`/posts/:id/revisions/:revisionId` | PostEdit                 | `listRevisions/view/restore`，`revisions` 只有摘要，`revision` 是完整版本，`restoredId` 标识恢复结果                                                                                          |
| `/notes`                                                   | Notes                    | `catalog.notes(api)`：`list/edit/publish`、`addImage/removeImage/moveImage`                                                                                                                   |
| `/albums`                                                  | Albums                   | `catalog.albums(api)`：`list/edit/publish`、`addPhoto/removePhoto/movePhoto`                                                                                                                  |
| `/projects`、`/friends`、`/pages`                          | Projects、Friends、Pages | `catalog.projects/friends/pages`：`list/edit`，页内新建和编辑                                                                                                                                 |
| `/tags`                                                    | Tags                     | `catalog.tags(api)`：`list.items` 含数量，`form.from/to`、`rename()`、`remove(tag)`、`updated`                                                                                                |
| `/library`                                                 | Media                    | `media.mediaLibrary(api)`：`list/inspect(id)/references/remove(id)`，`queue.enqueue(files)`、`items[].cancel()`、`clear/dispose`                                                              |
| `/comments`                                                | Comments                 | `comments.comments(api, admin.badge)`：`owner/postId/list.filters.status`、`apply/go/selected/selectAll/moderate/startReply/reply/approve/reject/remove/spamSource`、`posts`、可写的 `result` |
| `/settings`                                                | SiteSettings             | `settings.siteSettings(api)`：`site`、`addLink/removeLink/analytics`                                                                                                                          |
| `/settings/deploy`、`/guide`                               | DeploySettings、Guide    | `settings.deploySettings/writingGuide`，约定只提交 `conventions`                                                                                                                              |
| `/tokens`                                                  | Tokens                   | `settings.tokens(api)`：`list/form/create/remove`，仅创建响应有 `secret`，关闭或卸载调用 `dismiss()`                                                                                          |
| `/deploy`                                                  | Deploy                   | `operations.deployments(api, later?)`：`list/trigger/action/last`，卸载调用 `dispose()`                                                                                                       |
| `/activity`、`/backup`                                     | Activity、Backup         | `operations.activityLog(api)` 返回分页列表，设置 `filters.group/q` 后调用 `apply()`。`operations.backup(api, download?)` 提供 `task/download()`                                               |

### 绑定约定

- 文章组件初始化时从 `admin.openEditor()` 取 `{ model, load, close }`，在组件初始化阶段调用 `model.watch()`，挂载时调用 `load()`，卸载时调用 `close()`。`form` 会随加载和保存被替换，用 `model.form` 或 `$derived(model.form)` 绑定，不要只取一次。`src/components/Body.svelte` 是普通文本框，保留 `bind:value`、`name` 和 `locate(line)` 即可替换；`issues` 含可显示的 `label` 和从 1 开始的 `line`，全局提示为 `null`。
- `postEditor(api, initialId, created, later?)` 在新建、草稿和定时中停顿 1 秒后自动保存到服务端。状态为 `idle/pending/saving/failed/conflict`，在途修改合并到下一轮。定时发布的 `at` 和令牌到期时间用浏览器本地时间输入，提交为 UTC。
- 已发布文章有改动时为 `unpublished`。停顿 1 秒后只写本机 `localStorage`，切页、关闭和会话失效暂停前补写，`needsConfirmation` 仍提示离页。只有点击「更新已发布文章」才通过 `updatePublished()` 提交表单。成功时只清理本实例的备份，在途新增输入按新序号和新基线继续备份，仍须手动更新。修改期间暂停检查、撤回等依赖服务端内容的操作。
- 每个编辑实例独立使用 `bakablog:published:<编码后的文章 ID>:<随机实例 ID>`，存储 `{ version, savedAt, base, form }`。读写都校验正整数序号、UTC 保存时间和两份完整表单。打开文章时删除该文的旧单键，丢弃损坏的副本。表单无效或写入失败会保留上次有效副本并显示 `backupWarning`。编辑器打开期间监听 `storage`，其他页改写或删除相关备份时提示，选择中的列表同步刷新。
- 打开文章后，`backups` 按保存时间倒序列出各实例的 `key/version/savedAt/fields`。只要有候选即为 `recoverable`，先处理选择再编辑。`discardBackup(key)` 只丢弃选中项，`skipBackups()` 保留各份并继续编辑当前版本。`recoverBackup(key)` 把所选副本相对 `base` 的改动合到当前文章，恢复本身不发请求。先写本实例的副本，再清理未变化的原件。若合并后已无差异，直接清理所选原件。恢复后按当前文章状态决定自动保存或等待明确更新。
- 内容模型的 `edit` 提供 `id/form/action/edit(item)/reset()/save()/remove(id)`；`publish(id, visible)` 切换发布状态。站点的 `site`、部署设置、写作约定共用 `form/task/load()/save()/saved`。
- 留言的 `owner` 取 `all/guestbook/post`，指定文章时填写 `postId`。用模型的 `apply/go` 而非直接操作分页，以便重置选择。`remove(id)` 删单条，`remove()` 删除选择，均包含回复，显示 `result.count`，不要用选择数推断。`pendingCount(api)` 的 `count/load()` 由概览、导航和审核共用。
- `uploadQueue(upload, refresh)` 串行处理，单项有 `status/progress/media/error/cancel()`，离开媒体页时 `dispose()` 取消在途及排队项。媒体引用目前用媒体 ID 填写，不依赖正文编辑器。

## 契约边界

- 更新、发布、定时、恢复历史版本均带 `expectedVersion`，取自上次读取或成功写入返回的文章 `version`。收到带 `error.version` 的 409 时暂停远端写入，立即按原序号和原基线补写本地改动，保留本地备份计时器。对方的文章放在 `remote`，读取失败用 `loadRemote()` 重试。地址占用等无序号的 409 按普通失败处理。`previousSlugs` 由服务端维护。
- 在线冲突的 `conflictFields` 和每份候选的 `fields` 均按契约表单的顶层字段比较。`local/remote/both` 分别列出我改过、对方改过和双方都改过的字段，`overwritten` 只列双方改成不同值的字段。标签、封面和系列各按一个字段处理。在线比较以请求发出时的基线和当前输入为准，包含在途新增和撤销的修改。
- 输入已撤销且没有待重试操作时，直接载入最新文章，结束冲突。其余情况用 `resolve(false)` 采用对方版本，或用 `resolve(true)` 在最新文章上应用本地差异，仅在重叠处取本地值。只有发布、定时和恢复历史版本冲突时 `canRetry` 为真，重试沿用原操作与最新序号。普通保存遇到文章已发布，合并后仅按新序号备份，等待「更新已发布文章」。本来就由该按钮发起的更新可在确认合并后重发。再次冲突仍需选择。
- 部署记录是钩子的调用结果，不代表平台构建完成。手动触发请求期间每 2 秒刷新记录，结束再刷新一次。媒体引用接口不列具体历史修订，删除冲突时保留服务端原因。留言支持全部、留言板或一篇文章，不能只列全部文章留言；缺少待审来源时由服务端报错。
- 读者投稿和预检属于公开路由，只在客户端与联调覆盖，不是后台操作入口。浏览器真实跨域预检由浏览器发起。管理界面不加载第三方脚本或字体。

## 验证

从仓库根运行 `pnpm exec biome check apps/cms/admin` 和 `pnpm --filter @bakablog/cms-admin` 后接 `typecheck`、`test`、`build`。开发和构建会生成字体，也可单独运行 `fonts`。`editor.test.ts` 和 `navigation.test.ts` 通过 `vitest.config.ts` 的测试环境使用 Svelte 客户端编译，`watchEditor()` 在真实响应式作用域中挂载监听。`concurrency.test.ts` 通过临时 SQLite 和进程内 CMS 验证编辑冲突、回滚和定时清理。`src/tests/integration.test.ts` 通过 `createApp`、内存 SQLite 和临时媒体目录跑完整路由表，模拟浏览器的 Cookie 与来源头；外部部署钩子用假响应，不触发真实部署。
