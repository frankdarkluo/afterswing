# 我的档案 · 问题关系图（讨论稿）

入口：`prototype.html#memory` → 问题关系图。本地样稿包含 6 张正手技术卡，不读取用户档案。实线来自 `content/wiki/wiki.json` 的 related，不表示因果；虚线箭头是用户提出的影响方向；双圈是用户主动标记的候选根因，允许零个或多个。点大小只数直接邻居。点选节点只高亮相邻连线，不展开详情，也不提供编辑或保存。旧版在本机保存的标记和推测继续用于显示，不修改已有数据。

- [Obsidian Graph view](https://help.obsidian.md/plugins/graph)：借鉴局部邻域和连线，不沿用节点大小作为问题严重性的暗示。
- [D3 force simulation](https://d3js.org/d3-force/simulation) 与 [collision](https://d3js.org/d3-force/collide)：确定性初始化、弹簧/排斥和标签占位。此页采用经适配的 Neon xhigh 原生 JS 布局草案，不引入 D3，不在每次重绘后持续做物理模拟。
- 这是刻意限制的小图；未来接真实档案应先按用户选中的问题提取局部图，保留来源、训练记录和可撤销的用户判断，不能自动把连接多的点叫作根因。
