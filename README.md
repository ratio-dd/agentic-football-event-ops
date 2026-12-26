# AFC Workbench

参与者用邮箱登录后自动领取一份 Workshop 与 Player Portal 资源；工作人员可以管理队伍、导入资源、按邮箱找人并确认完成。模型保留 `Participant → Team → Resource`，登录时先创建单人 Team，工作人员可把成员合并到其他队伍、拆分或拆为单人队。

本仓库当前 `main` 已在 MVP 底座恢复“组队与资源分配”“赛程积分（小组赛 + 淘汰赛）”和“公开只读大屏”模块。旧版完整工作台保留在标签 `legacy/full-workbench-v0.1.0` 中作为归档；产品方向与待讨论问题见 GitHub Issue #3。

架构、页面和反馈验证闭环均已确认。现在提供三种显式模式：`AUTH_MODE=email` 填写邮箱直接领取、`cognito` 真实邮件 OTP，以及只用于本地的测试 OTP demo。2026-10-14 已获授权将 email 模式部署到现有 Lightsail，[线上网站](https://afc.awscommunity.cn/2026-autumn-events) 与[工作人员后台](https://afc.awscommunity.cn/2026-autumn-events/staff)继续使用原 UG 域名；旧数据保留。

2026-10-17 最新确认：CSV 使用 `workshop_url,team_code` 两列，按行绑定，自动汇总任意数量的可复用 Workshop 入口。Player Portal 与补充教程 URL 在后台统一配置，库存仍只统计一组。根路径和旧 `/admin` 跳转到活动入口。绑定规则见[架构与领域模型](docs/architecture-and-domain.md)。

## 10 月 17 日活动备用入口

用户已接受本次现场活动使用自填邮箱：不发送验证码、不验证邮箱归属。同一个规范化邮箱仍取得原 Participant、Team 和 Resource；**知道别人的邮箱也能取得其资源**，不可将该模式描述为邮箱身份验证。工作人员后台继续使用独立密码。

通过 `AUTH_MODE=email` 显式启用，OTP 模式不存在这个绕过入口。活动名称为“深圳Community Day workshop”，教程 URL 由后台配置，留空时隐藏入口。旧站数据保留、不迁移，新版使用独立数据库。部署包及回退步骤见 [部署说明](deploy/README.md)。

## 启动演示

需要 Node.js 24 或更新版本。安装开发依赖后启动：

```sh
npm install
npm run demo
```

- 参与者入口：[http://localhost:4380/](http://localhost:4380/)。输入例如 `lin@example.test`，点击发送验证码；测试验证码直接显示在卡片里。
- 工作人员入口：[http://localhost:4380/staff](http://localhost:4380/staff)。本地演示密码为 `demo-staff`。
- 同时体验两个角色时，分别使用普通窗口和无痕窗口；同一浏览器会话登录另一个角色会替换原身份。
- 演示只监听 `127.0.0.1`，不支持以 `NODE_ENV=production` 启动。`npm start` 要求显式配置 OTP provider，不会悄悄启用测试登录。

首次启动在 `.local-data/minimal-demo-v2.db` 创建两份虚构 Team Code，以及公共 Workshop/Player Portal 占位入口。在后台活动配置中清空 Event Code 并保存带 Code 的完整 URL，即可演示另一种入口。后续重启保留数据，不补库存；原本地 v1 演示库保留。

原 `.local-data/event.db` 保留。打开旧版数据库时明确拒绝，不自动迁移、清空或拆分已有 Team。

## 本地真实邮件 OTP

本机已配置 `.env.local-otp`，运行：

```sh
npm run otp:local
```

入口为 [http://localhost:4381/](http://localhost:4381/)，后台为 `/admin`。使用现有 `us-east-1` Cognito Essentials User Pool 和无客户端密钥的 App Client；SES 沿用已验证的 Gmail 发件地址。当前只允许指定的已验证测试邮箱登录，SES 仍在沙箱中。

配置模板见 [.env.example](.env.example)。实际配置与随机后台密码只保存在被 Git 忽略的 `.env.local-otp`；应用不需要 AWS Access Key、IAM 登录凭据或客户端密钥。`COGNITO_USER_POOL_ID` 用于记录资源，运行时认证使用 Region 和 Client ID。本机 Node v25.9.0 已验证 `NODE_USE_ENV_PROXY=1` 可使用现有 HTTPS 代理；没有代理需求的环境无需该项。

联调使用独立的 `.local-data/minimal-real-otp.db`。其中一份资料明确标记为本地占位资源，Workshop、Player Portal 与教程链接指向 4380 的演示页面；体验这些入口时另开终端运行 `npm run demo`。它们不能用于真实活动。

验证码挑战有效期为 5 分钟，重发间隔 30 秒，最多尝试 5 次。验证码只通过邮件接收，不显示在网页或 API 响应中。服务重启后需重新发送验证码、登录，SQLite 中的原 Team 和资源保持不变。

2026-10-17 更新：两列 CSV 和可配置补充教程已上线，当前版本为 `e5e4b3464a13`（支持用户指定的简单后台密码），公网验证通过；本次发布结果见 `output/release-verification/production.json`。

## 演示流程

1. 用 `lin@example.test` 登录，复制两种 Code，打开平台入口和教程。
2. 后台按邮箱搜索，展开资源详情，勾选完成，刷新确认保存，也可取消。
3. 第二个邮箱领取另一份 Team Code；可以在 CSV 中填写不同 Workshop URL 后直接导入，用多个邮箱检查各自对应的入口。
4. 后台导入新资源，第三个参与者点击“刷新资源”，使用原 Team 自动领到资源。

可用于第 4 步的文件见 [补充演示资源 CSV](demo/refill-resources.csv)。后台下载的 [空白模板](public/resource-template.csv) 用于自行准备资源。

CSV 使用两列，每行填写一个 Workshop URL 与对应的 Team Code：

```csv
workshop_url,team_code
https://workshop.example.test/one,TEAM-001
https://workshop.example.test/two,TEAM-002
```

CSV 每行填写完整 Workshop URL 与对应 Team Code，同一链接可重复使用；后台自动汇总入口，不需要提前确定数量、命名或选择 Workshop。可在“活动配置”按链接补填可选 Event Code；Player Portal URL 全活动共用。链接已含 Code 时 Event Code 留空，参与者不显示复制。修改入口只影响绑定它的资源；参与者始终只看到自己那一套入口。

同一 Code 绑定相同 Workshop 时重复导入跳过；已绑定其他 Workshop 时整批拒绝，不替换原绑定或分配；空白行忽略，格式错误按实际行号报错，整批不导入。旧单列和 6 列模板会提示下载新版。库存只显示一组总份数、已领取和剩余。字段 ID 自动生成，操作者不填 id/label。

教程属于活动，在后台“活动配置 → 补充教程 URL（可选）”维护。参与者页面顺序为 Workshop → 补充教程 → Player Portal，教程在新标签页打开；留空不显示，保存后刷新参与者页面生效。链接可稍后填写，重启不会覆盖。`TUTORIAL_URL` 仅用于首次建库的初始值。

## 组队与资源分配

工作人员后台“组队管理”可查看每支队伍、成员与共用资源，并执行：

- 选定成员移入其他队伍：目标队伍保留自己的 Team Code；源队伍被清空时，其 Team Code 释放回库存，目标没有资源时会在释放后领取一份可用资源。
- 选定成员拆为新队伍：原队伍保留自己的资源，新队伍自动领取一份可用资源（库存为空则暂不分配）。
- 整队拆为单人队：保留最早成员与原队伍资源，其他成员各自新建单人队伍并领取可用资源。

参与者页面显示自己的队伍编号、同队成员邮箱及共用资源。合并、拆分、移动与解散动作写入 `audit_log`，工作人员后台显示最近操作记录。队伍编号由活动级单调序列分配（SQLite v7 `events.next_team_seq`），队伍被清空或删除后编号不会复用；已确认参赛的队伍不能通过移出全部成员被静默删除，须先取消参赛确认。

## 赛程与积分

工作人员后台也提供“赛程与积分”面板，规则参考旧版并适配当前队伍模型：

- 队伍领取资源后可在“组队管理”中确认参赛；冻结名单前仍可取消。已冻结队伍不能再移动成员、拆分或解散。
- 冻结当前全部已确认参赛队伍（4–32 支），然后生成小组赛。小组数量为不小于 `ceil(队伍数 / 4)` 的最小 2 的幂，每组最多 4 队，采用单循环。
- 每轮只录入当前轮比分；小组赛 3/1/0 积分，同分按净胜球、进球数、本地队伍编号排序。当前轮全部完成后才能进入下一轮。
- 全部小组赛结束后每组前 2 名晋级淘汰赛，按标准种子对阵单场淘汰；淘汰赛不允许平局。半决赛结束后自动生成冠亚军决赛和三四名决赛，逐轮录入赛果。种子规则是确定性的：晋级队伍按小组编号、组内名次排列，首轮按 `1 vs N, 2 vs N-1` 首尾配对；2 个小组时首轮为交叉对阵，4 个及以上小组时不额外保证回避同组重逢。当前不发随机签，若未来改为抽签需记录种子/结果并替换测试。
- 作废赛程会删除全部赛果并解除名单冻结，但保留队伍参赛确认；可重新冻结并生成新赛程。
- 已确认参赛的队伍在参与者页面看到自己的小组积分、对阵与赛果。资格确认、冻结、生成、录赛果、推进轮次与作废都写入 `audit_log`。

## 公开只读大屏

`/display`（设置 `APP_BASE_PATH` 时为 `<前缀>/display`）是现场公开只读页面，无参与者邮箱、资源或工作人员控件，每 5 秒自动刷新：

- 现场进程：活动名、下一场对阵、各组积分榜和本轮赛果。
- 淘汰赛对阵图：按轮次显示半决赛/决赛/三四名决赛卡片、比分与冠军；淘汰赛生成后默认进入该视图。
- 仅提供“现场进程 / 淘汰赛对阵图”视图切换按钮；Staff/Admin 操作仍只在受密码保护的后台。

## 活动配置（品牌、文案、主题、开关与规则）

活动级配置保存在 `events.config_json`（SQLite v7），默认值只在 `src/config/event-config.js` 维护一份，主要品牌、术语、主题变量和文案由配置驱动。统一事件设置由 `src/domain/event-settings.js` 的 `eventSettingsView`（`config` + `resources`）和 `updateEventSettings`（单个事务原子保存配置与入口资源）管理；工作人员页“活动配置”可编辑入口、教程、品牌、功能开关、比赛规则、主题颜色及术语/文案 JSON。`GET /api/admin/state` 只返回一份 `settings` 模型，`POST /api/admin/event/settings` 是统一保存入口；旧的 `/api/admin/event` 与 `/api/admin/event/config` 仅作为兼容别名走同一更新管线。配置 JSON 或赛程规则快照损坏时会返回明确的 `EVENT_CONFIG_CORRUPT` / `TOURNAMENT_RULES_CORRUPT` 错误并记录日志，不再静默回退默认值；工作人员可用 `POST /api/admin/event/config/reset` 恢复默认配置。所有领域写事务统一走 `src/db/transaction.js` 的 `withTransaction`，静态检查禁止在事务模块之外手写 `BEGIN/COMMIT/ROLLBACK`。服务端和浏览器共用的 HTML 转义与文案 token 解析放在 `public/copy-utils.js`。配置读取按数据库与活动缓存不可变校验快照；原始 `name/config_json` 变化时自动失效，因此常规读取不再重复解析和校验整份配置。公开页面模板、脚本和样式不再包含固定中文文案或十六进制颜色：所有页面标签、按钮、提示、确认信息和主题色均来自事件配置或 `/theme.css` 变量（包括移动端资源标签），`npm run lint` 与静态契约测试会拒绝回退。

配置段落：

| 段落 | 内容 |
| --- | --- |
| `brand` | 活动名称、品牌副标题；`config.brand.name` 是页面与接口的读取来源，写入时同步旧 `events.name` 列 |
| `labels` | `workshop`、`portal`、`teamCode`、`eventCode`、`tutorial`、`staff` 等术语 |
| `copy` | 参与者/工作人员页面、资源卡片、导入说明和大屏文案；支持 `{workshop}`、`{teamCode}` 等占位符 |
| `theme` | `primary`、`primaryDeep`、`accent`、`surface`、`text`、`muted`、`border` 等十六进制颜色；由动态 `/theme.css` 输出为 CSS 变量 |
| `features` | `teamGrouping`、`competition`、`display`、`tutorial` 开关；关闭后对应界面隐藏，相关接口返回 409/404 |
| `competition` | `minTeams`、`maxTeams`、`maxTeamsPerGroup`、`qualifiersPerGroup`、`points`、`allowGroupDraw`、`thirdPlace` |

HTML 页面使用 `{{brand.name}}`、`{{labels.workshop}}`、`{{copy.completionCriterion}}` 等占位符，服务端在返回页面前用配置替换；主题色映射为 `var(--event-*)`。赛程生成时把当时的比赛规则快照写入 tournament，之后修改事件配置不会改变已生成赛程；已有赛程时禁止修改比赛规则。每组晋级数必须是 2 的幂，且保存配置、冻结名单和生成小组赛都会用同一份 `competitionPlan` 校验，避免生成空组、单队组或无法继续淘汰赛的赛程。

```json
{
  "brand": { "name": "社区实验室", "label": "Workshop" },
  "labels": { "workshop": "Workshop", "portal": "Player Portal", "teamCode": "Team Code", "eventCode": "Event Code" },
  "copy": { "participantIntro": "先完成 {workshop}，再进入 {portal}。" },
  "theme": { "primary": "#0f3d2e", "accent": "#c6f36b" },
  "features": { "teamGrouping": true, "competition": true, "display": true, "tutorial": true },
  "competition": { "minTeams": 4, "maxTeams": 32, "maxTeamsPerGroup": 4, "qualifiersPerGroup": 2, "points": { "win": 3, "draw": 1, "loss": 0 }, "allowGroupDraw": true, "thirdPlace": true }
}
```

## 当前接口

| 接口 | 用途 |
| --- | --- |
| `GET /api/config` | 只读公开活动名称、认证模式和页面配置；不返回 Workshop 入口、Event Code 或教程 URL |
| `POST /api/auth/otp/request` | 通过当前 provider 请求验证码 |
| `POST /api/auth/otp/verify` | 验证挑战、创建或恢复参与者与 Team、自动领取 |
| `POST /api/auth/email` | 仅 email 模式启用，按自填邮箱创建或恢复参与者并领取；不验证邮箱归属 |
| `POST /api/auth/login` | 工作人员登录，传入 `role: "admin"` 与密码 |
| `POST /api/auth/logout` | 退出并撤销会话 |
| `GET /api/me` | 只读当前身份、个人资源、队伍与赛程 |
| `GET /api/display` | 公开只读大屏数据：活动名、赛程、积分与对阵，不含参与者邮箱或资源 |
| `POST /api/me/resource` | 重新取回或领取自己的资源，可重复调用 |
| `GET /api/admin/state` | 工作人员查看统一 `settings`、库存、名单、队伍与最近组队记录 |
| `POST /api/admin/event` | 工作人员原子保存 `workshops` 列表与公共 `gamePortalUrl` |
| `POST /api/admin/event/settings` | 统一保存 `config` 与 `resources`；任一校验失败则全部回滚 |
| `POST /api/admin/event` | 兼容别名：按 `resources` 保存活动入口与教程 |
| `POST /api/admin/event/config` | 兼容别名：按 `config` 保存活动品牌、文案、主题、功能开关与比赛规则 |
| `POST /api/admin/event/config/reset` | 清空损坏或不需要的配置，恢复默认活动配置 |
| `POST /api/admin/resources/import` | 提交 `csv` 和所选 `workshopId`，整批导入绑定资源 |
| `POST /api/admin/participants/:id/completion` | 设置明确的 `completed: true/false` |
| `POST /api/admin/teams/:id/move` | 把所选成员移入目标队伍，按规则保留或释放资源 |
| `POST /api/admin/teams/:id/split` | 把所选成员拆为新队伍并尝试领取资源 |
| `POST /api/admin/teams/:id/dissolve` | 把多人队伍拆为单人队，保留 1 名成员与原队伍资源 |
| `POST /api/admin/teams/:id/qualification` | 确认或取消队伍的参赛资格（需已有资源、冻结前） |
| `POST /api/admin/competition/freeze` | 冻结参赛名单（4–32 支已确认队伍） |
| `POST /api/admin/competition/unfreeze` | 赛程生成前解除名单冻结 |
| `POST /api/admin/competition/generate` | 按冻结名单生成小组赛与轮次对阵 |
| `POST /api/admin/competition/matches/:id/result` | 录入当前轮小组赛或淘汰赛比分 |
| `POST /api/admin/competition/advance-group-round` | 当前小组赛轮次完成后进入下一轮 |
| `POST /api/admin/competition/knockout` | 小组赛完成后按每组前 2 名生成淘汰赛 |
| `POST /api/admin/competition/advance-knockout-round` | 当前淘汰赛轮次完成后生成下一轮（含决赛/三四名） |
| `POST /api/admin/competition/void` | 作废赛程并解除名单冻结，保留参赛确认 |

以上接口在设置 `APP_BASE_PATH` 后加上活动前缀，例如 `/2026-autumn-events/api/admin/state`；静态文件和模板同样跟随前缀。

健康检查保留 `GET /healthz` 和 `GET /health`。旧注册密码与手动分配/撤回接口未恢复；组队、赛程积分与公开只读大屏已按 MVP 模型重新实现。

## 验证

```sh
npm test
npm run lint
npm run test:e2e
```

Node 检查覆盖领域、真实 HTTP、权限、并发领取、导入保护、配置与文件数据库重启。Playwright 用真实前后端跑各类页面及异常恢复，覆盖 1365×768 桌面和 390×844 窄屏。每次 `npm run test:e2e` 使用临时目录下的独立 SQLite 数据库（路径由 `playwright.config.js` 设置 `E2E_DATABASE_PATH`，结束时自动删除），不再使用固定的 `.local-data` E2E 数据库，也不能放入真实数据。截图和运行信息位于 `output/playwright/minimal-demo/`。

macOS 浏览器测试默认使用本机 Chrome；CI 使用 Playwright Chromium。当前结果为 95 项 Node 检查、12 项浏览器用例和语法检查通过，覆盖活动配置、统一事件设置与后台编辑界面、配置快照缓存、模板渲染契约、全公开文案与颜色配置化静态检查及检查脚本自测、配置规则与赛程不变量（含小范围穷举）、配置损坏恢复、事务回滚、共享文案工具、队伍编号单调序列、淘汰赛种子快照、限流桶回收、客户端非 JSON 响应处理、组队与资源分配、参赛确认、小组赛、积分、淘汰赛、参与者赛程与公开只读大屏。自动化中的 Cognito 响应由测试替身提供，不发送邮件；真实收信与人工提供验证码的浏览器验证单独记录。历史验证记录见 [demo 验证报告](docs/demo-validation.md)，其计数为各阶段历史结果。

## 设计依据

- [产品范围](AFC%20Workbench%20MVP%20Rebuild%20Spec%20v0.1.md)
- [架构与领域模型](docs/architecture-and-domain.md)
- [页面表现](docs/page-experience.md)与[静态布局稿](docs/page-layout.html)
- [反馈验证闭环](docs/feedback-validation.md)
- [领域词汇](CONTEXT.md)
