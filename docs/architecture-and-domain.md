# 最简 MVP：架构与领域模型

日期：2026-10-14。状态：架构、[页面表现](page-experience.md)与[反馈验证闭环](feedback-validation.md)均已确认。本地 demo 与 Cognito 真实邮件 OTP 已实现；email 直入版已获授权部署到现有 Lightsail，结果见[验证报告](demo-validation.md)。

2026-10-17 最新业务澄清：Workshop 数量不预设，CSV 两列 `workshop_url,team_code` 自动创建或复用入口并绑定个人 Code。Player Portal 与可选补充教程 URL 全活动共用，后台配置。容量按 Team Code 统一统计。

本日追加的已确认决策：10 月 17 日深圳Community Day workshop 可用 `AUTH_MODE=email`，自填邮箱直接领取，跳过本 APP 的邮箱归属验证。域模型仍按邮箱保证一个 Participant、一个 Team、一份资源；它不能证明操作者拥有该邮箱。知道邮箱即可取回对应资源这一限制已向用户说明并接受。工作人员权限不变，Cognito 模式和外部平台登录不变。

`POST /api/auth/email` 仅在 email 模式开放；OTP 模式只接受 provider 返回的已验证邮箱，不允许该接口绕过验证。领域接口 `ensureParticipant({ eventId, email })` 只维护邮箱与资源关系，由路由按当前入口模式决定邮箱来源。以下 OTP 验证职责只适用于 Cognito 模式。

2026-12-24 更新（v4）：在 MVP 上恢复 Staff 组队与资源分配。参与者登录仍自动创建单人队并领取资源；Staff 可把成员移入其他队伍、拆分为新队或拆为单人队。合并时目标队保留自己的资源，被清空的源队 Team Code 释放回库存；目标无资源时随后领取可用资源。拆分时原队保留资源，新队自动领取可用资源。组队操作写入 `audit_log`。

2026-12-24 更新（v5）：在 MVP 上恢复赛程与积分。队伍有资源后可由工作人员确认参赛；冻结 4–32 支已确认队伍后生成小组赛（每组最多 4 队、单循环、前 2 名晋级）；工作人员逐轮录入比分并按 3/1/0 积分与净胜球、进球数、队伍编号排名；全部小组赛后生成单场淘汰赛，半决赛后生成冠亚军决赛与三四名决赛。工作人员可作废赛程并解除冻结。新增 v5 表：`competitions`、`competition_teams`、`tournaments`、`tournament_groups`、`tournament_group_teams`、`matches`，并为 `teams` 增加 `qualified_at`。公开只读大屏已通过 `/display` 与 `GET /api/display` 恢复，只暴露活动名与赛程积分公开视图，不包含参与者邮箱、资源或任何后台操作。当前只有一种工作人员后台身份，旧版 Staff/Admin 分离权限未恢复。

2026-12-25 更新（v6）：活动可配置化进入数据库与页面。新增 `events.config_json` 与 `tournaments.rules_json`（SQLite v6）；`src/config/event-config.js` 统一维护默认配置与校验。品牌名/副标题、术语、主要文案、主题色、功能开关（组队/赛程/大屏/教程）与比赛规则来自活动配置：HTML 用占位符由服务端渲染，主题色由 `/theme.css` 输出 CSS 变量；赛程生成时快照比赛规则，之后修改配置不影响现有赛程。已有赛程时拒绝修改比赛规则。`config.brand.name` 是活动名称的读取来源，启动播种不再覆盖已有活动名称。`src/domain/competition-plan.js` 统一校验分组与晋级不变量，配置保存、冻结名单和生成小组赛共用。匿名 `/api/config` 只返回公开活动名称与页面配置，不返回 Workshop 入口或 Event Code。领域写事务统一使用 `src/db/transaction.js` 的 `withTransaction`，嵌套调用会被明确拒绝，`npm run lint` 的静态检查禁止在事务模块之外直接写事务 SQL。损坏的 `config_json` 和 `rules_json` 会显式报错并写日志，后台可通过 `/api/admin/event/config/reset` 恢复默认配置。HTML 转义与文案 token 解析由 `public/copy-utils.js` 在服务端和浏览器之间共享。`getEventConfig` 按数据库与活动缓存深度冻结的校验快照，并用原始 `name/config_json` 指纹检测变化；重复读取避免重复 JSON 解析和字段校验。`src/domain/event-settings.js` 统一 `config + resources` 读模型与原子更新命令：`eventSettingsView` 返回单一 `settings`，`updateEventSettings` 在同一个事务内先更新配置再更新入口资源，任一步失败整体回滚；后台状态不再分叉返回 `event`/`config`，旧写入路由只作为兼容别名复用同一更新管线。公开页面、脚本和样式中不再保留固定中文文案或十六进制颜色：HTML 模板使用 `{{copy.*}}` 占位符，JS 使用 `copyText(key, vars)`，主题色和移动端资源标签通过 `/theme.css` 变量输出；`npm run lint` 和静态契约测试会拒绝新增硬编码中文文案或 CSS 颜色。

2026-12-25 更新（v7）：低优先级审查项收紧。SQLite v7 为 `events` 增加 `next_team_seq`，队伍编号单调递增且删除后不复用；拥有参赛确认的队伍不能因移出全部成员被静默删除。淘汰赛首轮配对抽成纯函数 `knockoutFirstRound`，固定为首尾配对并有快照测试；积分同分仍按净胜球、进球数、队号字典序。限流桶满时淘汰最旧桶而不是拒绝所有新 key；前端 `api()` 对反向代理返回的非 JSON 响应转为普通 HTTP 错误；请求体超限文案与 CSV 场景解耦。

功能范围以[产品设计](../AFC%20Workbench%20MVP%20Rebuild%20Spec%20v0.1.md)为准，术语见[领域词汇](../CONTEXT.md)。已确认保留本地 Team，一人自动创建一队。以下模块划分、字段、接口及运行方式作为后续设计依据。

推进顺序：架构与领域模型审阅 → 页面表现与交互审阅 → 根据两者设计反馈验证闭环 → 实现 demo。前三步已通过，本地 demo 已按此实现。

## 1. 总体架构

沿用现有单个 Node 应用、原生 HTML/CSS/JavaScript 和 SQLite。参与者与工作人员使用同一个应用的不同入口。

```mermaid
flowchart TB
  P[参与者浏览器] --> N[Node 应用]
  S[工作人员浏览器] --> N
  N --> A[认证 Module]
  N --> B[参与者与资源 Module]
  N --> Q[工作人员查询与完成确认]
  A --> O[邮件 OTP 服务]
  B --> D[(SQLite)]
  Q --> D
  P -. 打开链接 .-> W[AWS Workshop]
  P -. URL 与 Team Code .-> G[Player Portal]
  P -. 查看教程 .-> T[飞书等外部文档]
```

网站负责身份、资源归属和人工完成标记。Workshop 环境、5 个 agents 和对战由外部平台负责；本应用只保存发放所需的入口与访问码，不调用外部平台的管理接口，也不保管 AWS 账号密码或部署密钥。

demo 按单 Node 进程、单 SQLite 文件运行。SQLite 保存业务数据；沿用应用 Cookie Session，服务重启后重新登录，原队伍、资源和完成标记仍然保留。不增加微服务、队列、缓存服务或新的前端框架。

## 2. Module 与职责

| Module | 少量对外 Interface | 内部负责的事情 |
| --- | --- | --- |
| 认证 | 请求 OTP、验证 OTP、工作人员登录、读取与结束 Session | 邮箱验证、验证码挑战状态、失效与重试限制、Cookie、角色判断 |
| 参与者 | 按已验证邮箱取得或创建参与者、设置完成标记 | 邮箱规范化、首次登录创建单人队、Participant 与 Team 一起创建、完成标记保存 |
| 资源 | 导入资源、为 Team 取得或分配资源 | CSV 校验、重复资源检查、已分配资源保护、并发领取与重复调用 |
| 队伍 | 移动成员、拆分新队、拆为单人队、列出队伍与组队记录 | 成员归属校验、目标保留资源、清空队伍释放资源、新队领取资源、事务与审计 |
| 页面数据查询 | 当前参与者视图、工作人员列表与队伍 | 拼装所需字段，不在查询时创建队伍、发放资源或推断外部进度 |

这些 Module 留在现有 `src/auth`、`src/domain` 和 `src/routes` 中，不增加分层目录。首次登录的 Team 创建由参与者 Module 内部完成；Staff 组队操作由 `src/domain/team.js` 负责。

HTTP 路由检查身份并调用对应 Interface。当前 Event 来自服务端活动配置；邮箱和 Team 身份来自服务端认证结果与 Session，不采用浏览器传入的任意邮箱或 Team ID 作为资源所有权依据。

### 邮箱 OTP 的接入

已采用 Amazon Cognito 原生邮件 OTP，由 Node 调用 AWS SDK，网站保留自己的邮箱与验证码表单。AWS 支持自定义应用无密码注册，以及确认注册后衔接首次登录；邮件 OTP 需要 Essentials 或以上档位及 Amazon SES 发信配置。[无密码注册](https://docs.aws.amazon.com/cognito/latest/developerguide/signing-up-users-in-your-app.html)、[OTP 与首次登录](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-authentication-flow-methods.html)、[邮件配置](https://docs.aws.amazon.com/cognito/latest/developerguide/user-pool-email.html)。

认证 Module 内部处理首次注册、未完成验证和再次登录的差异，给领域逻辑的结果只有可信的已验证邮箱。短信、密码和 AWS Builder ID 联合登录不属于本 APP 的登录范围。

`createCognitoOtp` 只提供 `request(email)` 与 `verify(challengeId, code)`。内部使用 `SignUp`、`ConfirmSignUp`、`USER_AUTH / EMAIL_OTP` 和必要时重发确认码；认证成功后，通过 `GetUser` 核实 `sub`、`email_verified=true` 和挑战绑定的邮箱。AWS Session 与 token 留在服务端，不交给浏览器、不写 SQLite。

本次实测 AWS 要求 User Pool 的第一认证因素列表同时保留 `PASSWORD`，不能仅填 `EMAIL_OTP`。网站仍只有邮件验证码入口，注册时不设置密码。App Client 无密钥，只启用 `ALLOW_USER_AUTH`；应用调用公开认证 API，不需要 AWS 管理凭据。没有新增 Lambda、托管登录域名或回调网站。

OTP 的发放和验证发生在数据库事务之外。挑战与邮箱绑定，验证成功前不创建本地 Participant/Team、不占用 Resource；验证接口不能用请求中的另一个邮箱替换验证结果。

应用 Session 只记录本地身份与有效期；通过 HTTPS 使用安全 Cookie。工作人员先沿用 `ADMIN_PASSWORD` 登录，只有一种后台权限。真实邮件联调位于 `us-east-1`，复用 SES 已验证的 Gmail 发件身份；本地 HTTP 的 Cookie 不设置 Secure，正式 HTTPS 需配置 `COOKIE_SECURE=true`。SES 仍在沙箱，当前应用仅允许指定测试邮箱；这不是公开活动容量或投递验收。

挑战在单进程内存中保存，5 分钟过期、30 秒重发冷却、最多 5 次尝试，并限制同时待验证的数量。重发替换本地旧挑战，同一邮箱请求串行处理。服务重启会使挑战与应用 Session 失效，业务数据仍保存在 SQLite。测试 OTP 保留给 `npm run demo` 和自动化检查，生产模式拒绝启用。

## 3. 领域关系

领域对象为 **Event、Workshop 入口、Participant、Team、Resource**。

```mermaid
erDiagram
  Event ||--o{ Participant : 包含
  Event ||--o{ Team : 包含
  Event ||--o{ Resource : 准备
  Event ||--|{ Workshop : 配置
  Workshop ||--o{ Resource : 对应
  Team ||--|{ Participant : 包含
  Team |o--o| Resource : 领取
```

- 一个 Participant 必须属于一个本地 Team；一个 Team 可包含一名或多名 Participant。
- 一个 Team 最多领取一份 Resource；一份 Resource 最多分配给一个 Team；同队成员共用这份资源的 Team Code 与 Workshop 入口。
- 一份 Resource 必须对应一个 Workshop 入口；一个入口可被多份资源复用。参与者登录自动领取时一并得到已绑定的入口，不自行选择或重新配对。
- 导入但未发放的 Resource 可以没有 Team；资源用完时，新 Participant 与 Team 可以暂时没有 Resource。
- 三者必须属于同一 Event。MVP 只操作当前活动，不提供活动切换与管理功能。
- Staff 可移动成员、拆分为新队或拆为单人队；每次操作在事务内更新成员、资源与 `audit_log`。

关联继续以 `participants.team_id` 和 `resources.team_id` 为准，不增加反向的成员列表或重复资源关联字段。

### 字段建议

以下描述业务字段，沿用已有命名。本地 demo 使用独立数据库；最简 v1/v2/v3 库可升级到 v4，原 event-ops 旧库仍不迁移。v2 的公共 Workshop 配置成为 Workshop 1，所有已有 Code 关联该入口；v3 升级到 v4 时允许参与者共享 Team 并新增 `audit_log`，身份、Team、分配和完成信息保留。

| 对象 | 字段 | 说明 |
| --- | --- | --- |
| Event | `id`、`name`、`tutorial_url`、`game_portal_url`、`created_at` | Player Portal 与可选教程由后台维护；教程不受重启覆盖 |
| Workshop | `id`、`event_id`、`position`、`url`、`code` | 按 CSV 链接自动创建/复用入口，Event Code 可在后台补填 |
| Participant | `id`、`event_id`、`email`、`team_id`、`completed_at`、`created_at` | 邮箱来自成功认证；必须属于一个 Team；完成情况记录在人身上 |
| Team | `id`、`event_id`、`code`、`created_at` | 本地队伍；登录时自动创建单人队，Staff 可调整成员；`code` 是本地编号 |
| Resource | `id`、`event_id`、`game_portal_code`、`workshop_id`、`team_id`、`assigned_at`、`created_at` | Team 独占 Team Code 及固定 Workshop 绑定，同队成员共用；未分配时 `team_id` 与 `assigned_at` 为空 |
| Audit | `id`、`event_id`、`action`、`team_id`、`detail`、`created_at` | 记录组队移动、合并、拆分与解散 |

`Team.code` 是沿用的本地编号，可用于内部定位，不是进入游戏的凭据。`Resource.game_portal_code` 才是页面上展示的 **Team Code**。页面不要求用户理解这两套编号。

`completed_at` 为空表示尚未由工作人员确认；有时间值表示已确认。取消勾选时清空，不再另存一个 `completed` 状态。

旧版 Team 的 `status`、`voided_at` 以及停用字段不在当前 MVP 中恢复；新参与者不保存密码或要求昵称。赛事字段与流程在后续模块另行设计。

### 资源入口规则

Event 保存公共 Player Portal URL。每个 Workshop 入口保存 URL 与可选 Event Code，Resource 保存个人 Team Code 及 Workshop 关联。修改某个入口仅影响绑定该入口的资源，不改变 Code 归属或其他入口。

- Workshop `url` 必填，`code` 可空。空表示无需展示手填 Code；非空则同时展示并支持复制。提供完整链接，应用不猜测或拼接平台 Code 参数。刚创建的活动保留一个待配置入口，绑定它的库存暂不发放。
- `game_portal_url`、`game_portal_code` 均必填，始终分别展示。
- 教程链接只保存在 Event，外部文档更新无需逐人修改资源。

### 必须保持的约束

1. `UNIQUE(event_id, email)`：同一活动内，一个规范化邮箱只对应一个参与者；沿用去首尾空格和小写规则，不额外合并邮箱别名。
2. `participants.team_id NOT NULL`：每人必须属于一个 Team，但多名参与者可以共享同一 Team；Participant 与 Team 首次登录在同一事务中创建。
3. `resources.team_id UNIQUE` 且允许空：一个 Team 最多占有一份资源。跨 Event 关联在领域操作中拒绝，并保留外键约束。
4. 同一活动的 Team Code 唯一；相同 Code + 相同 Workshop 跳过，相同 Code + 不同 Workshop 整批拒绝；`workshop_id,event_id` 外键防止跨活动绑定。
5. `team_id` 与 `assigned_at` 同时为空或同时有值；“可用/已分配”由关联推导，不另存资源状态。
6. 登出、重新登录或完成确认都不释放资源；组队移动/拆分/解散按规则保留目标资源或把多余 Team Code 释放回库存，不提供单独换码、撤回或回收单份资源的界面。
7. 组队动作原子更新成员、资源与审计记录，任一步失败全部回滚。

## 4. 三条核心写入流程

### 登录并领取资源

```text
验证邮件 OTP（外部请求，不占用 SQLite 事务）
  → 事务一：按当前活动和已验证邮箱查询
      已存在：返回原 Participant 与 Team
      不存在：同时创建 Participant 与一个 Team
  → 建立应用 Session
  → 事务二：为该 Team 取得或分配资源
      已有：返回原 Resource
      没有且公共入口已配置：锁定写事务，选择一份可用 Resource 并绑定
      公共入口未配置：不占库存，返回待配置提示
      库存为空：返回无资源，保留 Participant、Team 和 Session
  → 返回个人资源视图
```

两个事务各自完整提交，不嵌套、不跨邮件服务调用。资源 Module 沿用 SQLite `BEGIN IMMEDIATE`，在同一事务中完成“检查原资源、选择空闲资源、绑定”，唯一约束作为最后一道保护。重复请求不新建队伍、不多领资源。

如果建队已经提交而发放因临时数据库错误未完成，保留身份，返回可重试的错误；下次领取继续使用原 Team。补充库存后，参与者重新打开或刷新资源页时自动重试领取，无需再次输入 OTP（Session 有效时）。

领取动作使用可重复调用的 POST；GET 只读取。页面加载时自动调用领取动作，用户无需主动申请，也不需要工作人员逐人分配。

### 批量导入资源

CSV 两列 `workshop_url,team_code`，每行直接给出绑定关系，不选择编号或预设入口数量。相同规范化 URL 复用入口，新 URL 自动创建入口；创建入口和导入资源属于同一个事务。内部 ID 自动生成，空白行忽略；重复 Code 且 Workshop 一致时跳过，绑定不同 Workshop 则整批拒绝；错误行标出实际行号。导入只补库存，不更新已分配 Code 或归属。输入仍有大小限制，没有“最多 32 条”的业务规则。

统一库存为总条数、已关联 Team 的条数、两者之差；不另设 Workshop 库存。新活动的空白入口可在首次导入时复用；公共 Player Portal 未配置时不发放资源。同一 Code 对应其他 URL 整批拒绝，不自动改绑。

正式资源仅来自导入。现有自动生成 `WORKSHOP-xxx`、`PORTAL-xxx` 的 seed 不进入发放流程；未来演示数据只写入独立 demo 数据库。

### 工作人员确认完成

工作人员按邮箱找到 Participant，提交明确的“完成/未完成”值。完成时要求该参与者已经有 Resource；外部部署和对战是否完成，由工作人员现场核实。

重复提交“完成”保留原确认时间，提交“未完成”清空时间。使用明确值而不是“反转当前状态”，避免重复点击改变结果。记录属于 Participant，操作不改变 Team 或 Resource。

## 5. 应用接口建议

保留现有命名中仍有用的部分。以下接口在本地 demo 与真实邮件 provider 之间保持一致。另有只读的 `GET /api/config`，返回活动公开信息和认证模式，供登录页展示。

| Interface | 作用 |
| --- | --- |
| `POST /api/auth/otp/request` | 输入邮箱，开始或重发验证码挑战 |
| `POST /api/auth/otp/verify` | 验证挑战，取得或创建 Participant/Team，建立 Session 并尝试领取 |
| `POST /api/auth/login` | 仅保留现有工作人员密码登录 |
| `POST /api/auth/logout` | 结束 Session |
| `GET /api/me` | 读取自己的活动、Participant、Team 和 Resource；不再返回成员列表与比赛 |
| `POST /api/me/resource` | 根据 Session 中的参与者自动取得或领取资源；资源页自动调用 |
| `GET /api/admin/state` | 工作人员读取邮箱、资源和完成标记；小规模名单可在前端按邮箱筛选 |
| `POST /api/admin/event` | 工作人员保存 Workshop 列表、公共 Portal 与可选教程 URL；原子校验，教程留空隐藏，仅接受无内嵌凭据的 HTTP/S 链接 |
| `POST /api/admin/resources/import` | 工作人员以 `csv` + `workshopId` 批量导入资源 |
| `POST /api/admin/participants/:id/completion` | 工作人员设置明确的完成值 |

线上页面路径为 `/2026-autumn-events` 与 `/2026-autumn-events/staff`，API/静态文件加相同前缀，旧入口重定向；根 `/healthz` 保留。

个人查询和领取只使用 Session 里的参与者身份；所有后台 Interface 必须检查工作人员权限。验证码错误、Session 失效、库存为空、CSV 错误有明确结果，具体提示和交互留到表现设计。

`src/server.js` 已逐个等待异步路由结果，邮件请求不阻塞数据库事务。

## 6. 现有代码的保留与删减

| 位置 | 调整方向 |
| --- | --- |
| `src/server.js`、`src/db/sqlite.js`、`src/auth/session.js` | 保留基础结构，补齐异步认证、Session 有效期与 HTTPS Cookie 配置 |
| `src/domain/participant.js` | 保留邮箱规范化和 Participant/Team 同事务创建；改为验证后取得或创建，补完成标记 |
| `src/domain/resource.js` | 保留 CSV 解析、事务与一队一份资源的约束；改为自动领取，扩展入口字段 |
| `src/domain/team.js` | 按 v4 模型重新实现：Staff 移动成员、拆分、拆为单人队、资源保留/释放与审计 |
| `src/domain/competition.js` | 在 v5 关系表上重新实现参赛确认、名单冻结、小组赛、积分榜、淘汰赛与作废；`match.js`、`tournament-presets.js` 不恢复 |
| `src/routes/auth.js`、`participant.js`、`admin.js` | 保留认证、参与者资源与 Staff 组队接口；手动分配/撤回和赛事接口尚未恢复 |
| `src/routes/display.js`、`public/display.html`、`public/display.js` | 删除大屏路由、页面、脚本与各处导航入口 |
| `public/index.html`、`app.js`、`admin.html`、`admin.js`、资源导入页面与脚本 | 复用样式与基础交互；按已确认的页面表现调整 |
| 测试与 `package.json` 检查脚本 | 后续同步移除已删功能的引用；保留现有测试工具，验证内容见反馈验证闭环 |

当前数据库不能靠修改 `CREATE TABLE IF NOT EXISTS` 自动适配新字段和约束。demo 使用独立数据库，原数据库保留；如需迁移真实参与者或资源，先检查现有数据是否含多人 Team 或已发放资源，再单独处理，不自动拆队、清库或重新发码。

## 7. 用具体情况检查模型

这几项用于审阅职责与数据一致性；完整检查与复验方式见[反馈验证闭环](feedback-validation.md)。

| 情况 | 模型应产生的结果 |
| --- | --- |
| 同一邮箱在两个浏览器登录 | 同一 Participant、同一 Team、同一 Resource |
| 两个人同时领取最后一份资源 | 一人得到资源，另一人保留账号与 Team，收到库存为空结果 |
| 库存为空后工作人员补充资源 | 原参与者再次自动领取，复用已创建的 Team |
| 两条资源使用同一 Portal URL 和 Team Code | 导入整批拒绝，不形成两份看似不同的可发资源 |
| 已分配资源被再次导入 | 相同内容跳过；内容有变化整批拒绝，现有用户资源不变 |
| 工作人员取消完成标记 | 只修改完成确认，参与者的 Team 与 Resource 不变 |
| 服务重启 | Session 结束；重新验证邮箱后取回原业务数据 |

## 8. 已确认的设计取舍

保留 Team、首次登录自动建单人队以及以下设计取舍已由用户确认：

1. “身份与队伍创建”和“资源领取”分为两个短事务，库存为空时仍完成登录。
2. OTP 交给外部服务，工作人员沿用密码登录；demo 单进程运行，重启后重新登录。
3. 完成标记属于 Participant，教程与公共 Player Portal 属于 Event，Resource 保存队伍共用的 Team Code 及 Workshop 关联。
4. Staff 合并队伍时目标队保留自己的资源，其余被清空队伍的 Team Code 释放回库存；拆分新队从库存领取资源；组队动作保留审计记录。

页面表现与反馈验证闭环已确认。本地 demo 的实现与检查结果见验证报告，真实邮件和外部活动流程待验证。
