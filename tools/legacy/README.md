# 旧版单人训练工作区

这里保留同一套旧部署：[Next.js 网页](frontend/README.md)、[FastAPI 后端](backend/README.md) 和 [Compose / Caddy 部署](deploy/README.md)。它管理单个所有者的双 Wiki、训练卡和日记。新版私人教练不依赖这套部署，迁移源码也不会把旧记录导入新版。

## 已有部署先核对数据

1. 在原部署中用[备份命令](deploy/README.md#backup-and-restore)备份 SQLite，另存到私有位置，再恢复到**新文件**核对原记录。旧网页未提交的草稿需在原浏览器中另行导出。
2. 从 `tools/legacy/deploy/` 运行 Compose 前，核对原项目名和卷 `tennis_data`、`caddy_data`、`caddy_config`。沿用原项目名和挂载；若看到空库，先停下来核对卷和路径，不要覆盖旧库或删除卷。
3. 直接运行 Python 时，相对数据路径以 `tools/legacy/backend/` 为基准。请显式指向核验过的私有路径。旧配置、数据库、索引、教程原件和备份都不要随源码移动或提交；需要导入教程时只读挂载。

旧版检查分别在 `tools/legacy/frontend/` 和 `tools/legacy/backend/` 运行，见各自的 README。根目录的测试不覆盖旧版。
