# Roadmap Studio 项目迁移指南

更新日期：2026-10-25

本文说明如何把其他本地项目接入 Roadmap Studio，并让多个项目通过同一个本地主页面或 MCP 服务进行管理。

## 1. 数据归属

每个项目继续保存自己的 Roadmap canonical 数据：

```text
<project>/
└── docs/
    ├── roadmap/
    │   ├── features/<id>/feature.json
    │   ├── features/<id>/note.md
    │   ├── threads/
    │   ├── changesets/
    │   ├── events/
    │   ├── attentions/
    │   └── handoffs/
    ├── roadmap.json
    └── roadmap.md
```

`features/<id>/feature.json` 是特性的规范数据源。`roadmap.json` 只保存概览、排序和文件路径，不保存完整特性内容。`roadmap.json`、`roadmap.md` 和注意事项投影由 Roadmap Studio 生成，不要手工维护。

## 2. 单项目接入

```powershell
bun E:/src/SSLens/apps/roadmap-studio/src/server.ts -- --project-root E:/path/to/project
bun E:/src/SSLens/apps/roadmap-studio/src/cli.ts -- --project-root E:/path/to/project reindex
bun E:/src/SSLens/apps/roadmap-studio/src/mcp.ts -- --project-root E:/path/to/project
```

服务默认监听 `http://127.0.0.1:14177/`，可以通过 `ROADMAP_PORT` 修改端口。也可以使用 `--docs-root`、`ROADMAP_PROJECT_ROOT` 或 `ROADMAP_DOCS_ROOT` 配置路径。

## 3. 外部项目索引

如果多个项目不在同一个工作区的一级目录下，在负责启动 Roadmap Studio 的项目中创建：

```text
<host-project>/docs/roadmap-projects.json
```

示例：

```json
{
  "version": 1,
  "projects": [
    { "id": "sslens", "name": "SSLens", "projectRoot": "..", "header": { "eyebrow": "Roadmap / 2026", "title": "What is becoming next.", "lede": "A compact view of the project work." } },
    { "id": "fishman", "name": "FishMan 5.7 5.8", "projectRoot": "E:/ue/fishman 5.7 5.8", "header": { "eyebrow": "FishMan / Roadmap", "title": "What is taking shape next.", "lede": "A compact view of FishMan work." } }
  ]
}
```

相对路径相对于索引文件所在目录解析，绝对路径可以指向任意本地项目。当前项目的 `docs/roadmap-projects.json` 存在时，默认 server 和 MCP 入口会自动读取它。也可以显式指定：

```powershell
bun E:/src/SSLens/apps/roadmap-studio/src/server.ts -- --projects-index E:/path/to/roadmap-projects.json
bun E:/src/SSLens/apps/roadmap-studio/src/mcp.ts -- --projects-index E:/path/to/roadmap-projects.json
```

也可以设置环境变量 `ROADMAP_PROJECTS_INDEX`。一个进程只能选择项目索引或 `--projects-root` 其中一种发现方式。索引只负责发现项目，不能替代项目自身的 Roadmap 数据，也不需要复制 feature 文件夹。

## 4. 多项目工作区

如果项目都位于同一个工作区的一级子目录中，可以使用：

```powershell
bun E:/src/SSLens/apps/roadmap-studio/src/server.ts -- --projects-root E:/roadmap-workspaces
```

多项目工作区只扫描一级目录。项目 ID 默认由目录名生成；使用页面或 MCP 的 `list_projects` 确认最终的 `projectId`。

## 5. FishMan 当前配置

FishMan 的实际项目路径是：

```text
E:\ue\fishman 5.7 5.8
```

当前索引使用 `fishman` 作为项目 ID，因此启动服务后访问：

```text
http://127.0.0.1:14177/?project=fishman
```

FishMan 的 feature 仍然保存在：

```text
E:\ue\fishman 5.7 5.8\docs\roadmap\features\storage-system
```

## 6. MCP 调用规则

多项目 MCP 首先调用：

```json
{ "name": "list_projects", "arguments": {} }
```

之后所有项目级工具都必须带上 `projectId`：

```json
{
  "name": "create_feature",
  "arguments": {
    "projectId": "fishman",
    "id": "storage-ui-equipment-integration",
    "title": "仓储 UI 与装备接入",
    "status": "now",
    "summary": "..."
  }
}
```

项目级资源使用 `roadmap://projects/<projectId>/...`。缺少 `projectId` 时，服务会返回 `projectId is required when using multi-project discovery`。

## 7. 迁移和验收

已有 feature 文件夹可以直接保留，迁移后执行：

```powershell
bun E:/src/SSLens/apps/roadmap-studio/src/cli.ts -- --project-root E:/path/to/project reindex
```

检查以下内容：

- `feature.json.id` 与目录名一致。
- 长说明、决策和验证记录放在 feature 目录的 `note.md` 或独立文档中。
- 页面项目选择器中出现目标项目。
- 目标项目页面只显示自己的 feature。
- MCP 已先调用 `list_projects`，后续请求都带有正确的 `projectId`。
- Roadmap 数据没有被复制到 host 项目。

如果 feature 被写入错误项目，应移动整个 `features/<id>/` 文件夹，再分别执行 `reindex`。只修改标题或说明中的项目名不能修复归属，因为 Roadmap 根据 canonical 文件实际路径判断项目。

## 8. 回滚和限制

迁移前备份目标项目的 `docs/roadmap/`。出现错误时停止写入，从备份恢复后重新执行 `reindex`。修改 `roadmap-projects.json` 后需要重启服务。当前没有持久化的 `register_project` 或 `unregister_project` API；Roadmap Studio 也不会复制或删除项目目录。
