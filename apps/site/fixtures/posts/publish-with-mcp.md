{
"slug": "publish-with-mcp",
"title": "让 Agent 替我发文章",
"summary": "CMS 上开了一个 MCP 端点，Agent 拿着令牌就能传图、写草稿、发布。令牌的权限分得比较细。",
"channel": "tech",
"tags": ["博客", "MCP", "Agent"],
"series": { "name": "搭一个自己的博客", "order": 2 },
"publishedAt": "2026-12-11T04:00:00.000Z"
}
---

有时候文章是和 Agent 聊着聊着写出来的，写完还要自己复制到后台、传图、填标签，有点多余。所以 CMS 上开了一个 MCP 端点，让 Agent 自己把这些做完。

## 令牌和权限

在管理界面可以签发令牌，每个令牌只带需要的权限范围[^scope]：

- `content:read`：读文章、短记和标签
- `content:write`：新建和修改
- `content:publish`：发布与撤回
- `media:write`：上传图片
- `site:deploy`：触发前台重建

给 Agent 的令牌如果不带 `content:publish`，它就只能写草稿，发不发由我自己在后台决定。

[^scope]: 没有某个权限范围时，对应的工具不会出现在工具列表里，硬调用也会被拒绝。

## 一次完整的发文

```json
{
	"name": "create_post",
	"arguments": {
		"title": "让 Agent 替我发文章",
		"slug": "publish-with-mcp",
		"channel": "tech",
		"tags": ["博客", "MCP"],
		"body": "……"
	}
}
```

新建出来的是草稿。确认无误后再调用 `publish_post`，CMS 会通知前台重新构建，过一两分钟文章就上线了。

> 中文标题没法自动转成网址，所以 slug 要 Agent 自己起一个有意义的英文名。

## 用到的一点数学

构建耗时大致随文章数线性增长。设每篇渲染耗时为 $t$，固定开销为 $c$，则 $n$ 篇文章的构建时间约为

$$
T(n) = c + n \cdot t
$$

以现在的规模，$T$ 远不到需要优化的程度。
