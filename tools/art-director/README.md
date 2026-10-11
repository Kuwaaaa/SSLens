# art-director

`art-director` 用于采集视觉参考、提取可测量数据，并把证据整理成可审核的 element/system cards。

## 使用

```sh
bun install
bun run ad capture https://example.com
bun run ad system www.example.com
bun run ad serve --port 4173
bun run ad --lang en system www.example.com
```

`art-director.config.json` 顶层的 `language` 支持 `zh-CN`（默认）和 `en`；CLI 的 `--lang <zh-CN|en>` 会覆盖配置。生成卡包含 `lang`、inline Figures、Agent Opinion 和待人工填写的 Human Review。

推荐流程：`Brief → Harvest → System Analysis → Decompose → File → Map → Prototype → Port → Review`。Brief 模板位于 `guide/brief.template.md`，完整约束见 `guide/playbook.md`，样式 profile 模板见 `guide/style-profile.template.md`。
