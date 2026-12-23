# Lightsail 最简版部署与回退

沿用现有 Lightsail、afc.awscommunity.cn 与 Caddy。应用为单 Node 24 进程、SQLite，`AUTH_MODE=email`；用户自填邮箱直接进入，不验证邮箱归属，后台仍用独立密码。Cognito 保留，但本次不依赖 SES 审批，不修改 Gmail 发件身份。

## 活动入口与配置

- `APP_BASE_PATH=/2026-autumn-events`，参与者为 `/2026-autumn-events`，后台为 `/2026-autumn-events/staff`。
- 根路径与 `/admin` 自动跳转。静态文件、CSV 模板与 API 位于活动路径内；根路径 `/healthz` 保留供代理/容器健康检查。
- 后台“活动配置”保存一个或多个 Workshop URL 及各自可选 Event Code；Player Portal URL 全活动共用。URL 内已带 Code 时将 Event Code 留空，不自动猜测链接参数。
- 后台直接导入两列 `workshop_url,team_code` CSV，自动创建/复用 Workshop 入口，无需选择。重复 Code 绑定同一入口时跳过，绑定不同入口时整批拒绝。只统计一组库存；公共入口未填完整时不发放 Team Code。
- 教程在后台配置，位于 Workshop 和 Player Portal 之间，新标签页打开，留空隐藏。`TUTORIAL_URL` 仅为首次建库默认值，重启不覆盖后台设置。各 Workshop 与公共 Portal 入口保存在数据库里，重启不会被环境变量覆盖。

## 私有配置

复制 `production.env.example` 作为服务器私有 `.env.production`，权限 600。生产配置接受至少 8 字符的工作人员密码；2026-10-17 用户要求使用简单活动密码，仍由私有环境文件设置，源码没有默认口令。后续发布沿用已有密码。不得打包 AWS 管理凭据、真实 Code 或私有配置。当前密码在本机 `.local-data/production-release/admin-access.txt`。

旧仓库自动发布开关 `FEEDBACK_HOSTED_DEPLOY_ENABLED=false`，测试工作流保留，避免旧代码覆盖本版。后续维护必须使用对应发布目录的 Compose overlay 和配置。

## 数据库升级与切换

本版 schema 为 v3：Workshop 入口独立保存，个人 Team Code 通过外键绑定。最简 v2 库升级时将原公共入口保存为 Workshop 1，所有已导入资源自动关联它，保留参与者、Team、资源 ID、分配和完成标记；v1 可顺序升级，原 event-ops 库仍不迁移。

发布前备份当前库并下载到主机之外。在停服后将当前库及存在的 WAL/SHM 文件一致复制到可写临时目录，用 SQLite 备份 API 写入新版本独立卷，再让候选应用升级该副本。不要直接在只读挂载上打开 WAL 模式数据库：即使只读查询，SQLite 也可能需要创建侧文件。上一版卷原样保留供回退，避免旧镜像读取 v3 库。复制后核对参与者 ID/Team 对应、资源总量及完整性。

```sh
# 参数取自本次发布记录，不猜测上一个镜像或数据卷。
export AFC_IMAGE=afc-workbench-mvp:本次发布标签
export AFC_ENV_FILE=/home/ubuntu/afc-minimal-releases/本次发布标签/.env.production
export AFC_DATA_VOLUME=本次已复制的新版数据卷
sudo -E docker compose -p agentic-football-feedback \
  -f /home/ubuntu/agentic-football-event-ops/lightsail/docker-compose.feedback-ip.yml \
  -f /home/ubuntu/afc-minimal-releases/本次发布标签/deploy/compose.production.yml config --quiet
sudo -E docker compose -p agentic-football-feedback \
  -f /home/ubuntu/agentic-football-event-ops/lightsail/docker-compose.feedback-ip.yml \
  -f /home/ubuntu/afc-minimal-releases/本次发布标签/deploy/compose.production.yml up -d --no-deps app
```

仅重建 app；Caddy 容器、配置、80/443 和域名不改。app 不暴露宿主端口，只接受私有网络里的 Caddy。存在短暂停服窗口，不宣称零停机。

## 备份与回退

运行中的 SQLite 用备份 API，不直接复制 WAL 文件：

```sh
sudo docker exec agentic-football-feedback node deploy/backup-db.js /data/backup-唯一名称.db
```

复制备份到主机外并核对校验和。回退时使用上一个发布记录中的镜像、环境文件、overlay 和旧数据卷，执行 `up -d --no-deps app`；不要把旧镜像指向已升级的新卷，不使用 `down -v`。若新版已经产生业务数据，先备份，新旧两套数据不会自动合并。

原 event-ops 的 `agentic-football-feedback-data` 仍保留。首次最简 v1 发布为 `6d461b8d1935`，数据卷 `agentic-football-minimal-data`；后续精确发布状态见 `output/release-verification/production.json` 与服务器对应发布目录的 `deployed-verification.json`。

## 验证边界

本地检查覆盖两列 CSV、可选教程配置、公共入口更新、模式与角色隔离、活动路径、20 并发领取、备份及重启恢复，并对线上库副本执行真实升级。公网发布后检查健康、HTTPS、路径跳转、后台读取、原参与者和空库存，不将演示链接或测试 Code 导入生产。真实公共 URL、Team Code、教程及外部 Workshop/比赛仍需活动资料后验证。

## 2026-10-17 发布记录

发布前已从当前 v2 生产卷备份并下载，副本升级至 v3 后 1 位参与者、原 Team 和 0 份库存保持一致。上线精确状态见 `output/release-verification/production.json` 与对应 release 的 `deployed-verification.json`。密码调整后的当前版本为 `e5e4b3464a13`，上一版为 `c4cab4d45521`，回退卷为 `agentic-football-minimal-c4cab4d45521-data`，不要误用更早的 v1 卷。
