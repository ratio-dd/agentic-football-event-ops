# 最简 demo 验证报告

## 2026-10-16：多 Workshop 绑定候选版

本地实现与验证已完成，**尚未部署线上**：AWS CLI 返回会话过期，已请用户重新 `aws login --region us-east-1`。线上只读检查仍为 1 位参与者、0 份资源，正式入口未配置；当前线上版本仍是下文 2026-10-14 的单入口版。

- 后台支持添加多个 Workshop，分别保存 URL 和可选 Event Code；导入单列 CSV 前选择对应 Workshop。一个入口可复用给多份 Code，个人页面只显示自身绑定的入口。Portal URL 与一组库存继续共用。
- 同一 Code + 同一入口重复导入跳过；不同入口整批拒绝，已领取和未领取记录都不会悄悄改绑。新入口用稳定 ID，保存成功但响应丢失后重试不会重复创建。
- Node **49/49**、语法检查通过；原浏览器 **8/8** 通过，新绑定用例补齐“先展开导入面板”的测试步骤后定向重跑通过，共 **9 项**。覆盖两个入口、多个 Code 复用、冲突回滚、参与者显示正确链接/Code、页面刷新保持绑定、后台显示关联及手机布局。
- 候选生产容器 Node 24 / linux/amd64 / SQLite / email 模式完成 20 并发、两组各 10 个 Code 的正确绑定、错绑拒绝、备份和重启恢复；这不代表 Lightsail 容量压测。
- 原本地 v2 预览已停止；只读挂载其数据卷，复制完整文件集后用备份 API 生成一致副本并升级。1 位参与者、3 份资源及原入口/Code/分配保持一致，完整性和外键检查通过。**当前生产库的最终备份与副本升级仍待 AWS 登录。**
- 实际桌面 1365×768、手机视口 390×844 截图已查看，无横向溢出：[桌面后台](../output/playwright/minimal-demo/happy-path-Two-reusable-Wo-7f042-ject-cross-entry-duplicates/workshop-binding-desktop.png)、[手机后台](../output/playwright/minimal-demo/happy-path-Two-reusable-Wo-7f042-ject-cross-entry-duplicates/workshop-binding-mobile.png)。截图旁有实际运行信息，不代表真实手机验收。
- 独立 email 预览：[参与者](http://localhost:4384/2026-autumn-events)、[后台](http://localhost:4384/2026-autumn-events/staff)，本地密码 `demo-staff`。2 个 Workshop 和 4 个 Code 均为虚构演示资料，原预览数据卷保留。

本轮绑定实现记录见 [架构与领域模型](architecture-and-domain.md)。output/release-verification 的 container/browser/migration.json 与 production.json 属于历史本地验证证据，不随仓库分发，不应视为本轮已部署证据。

日期：2026-10-14。最新结论：**公共入口配置 + 单列 Team Code 库存已上线 [活动入口](https://afc.awscommunity.cn/2026-autumn-events) 和[工作人员后台](https://afc.awscommunity.cn/2026-autumn-events/staff)，公网验证通过。** 正式公共 URL、Team Code 与教程仍待活动资料。Cognito + SES 真实邮件登录仍保留；其既有验证记录见下文。用户接受 email 模式不验证邮箱归属，知道他人邮箱可以取回其资源。

## 公共配置、CSV 与活动路径：最新发布

- 线上镜像 `afc-workbench-mvp:1742bf76c278`，数据卷 `agentic-football-minimal-1742bf76c278-data`，schema v2。后台配置公共 Workshop URL、可选 Event Code 与 Player Portal URL；CSV 只需 `team_code`，重复 Code 跳过，库存统一为总量/已领取/剩余。
- 根路径跳转 `/2026-autumn-events`，旧 `/admin` 跳转 `/2026-autumn-events/staff`；页面、API、静态文件和模板均支持活动前缀。域名、Caddy 容器和配置未变，后台密码沿用。
- Node **44/44**、浏览器 **8/8**、语法检查通过。覆盖单列导入、两种公共 Workshop 入口、设置保存失败后重试、刷新保留编辑、权限及路径。候选 amd64 生产容器另完成 20 并发独占领取、备份和重启恢复；这不是 Lightsail 容量压测。
- 先验证生产备份副本升级，再停服复制当前库到新卷升级；原 1 位参与者、Team 和完成信息的摘要一致，0 份资源，SQLite 完整性为 ok、外键错误为 0。原 v1 数据卷和镜像保留，最终切换前备份已下载本机私有目录。
- 首次切换因只读挂载下 SQLite WAL 侧文件创建失败自动回退，旧服务恢复；改用停服后的完整文件集副本执行备份 API 后，第二次切换成功。没有将旧镜像接到 v2 库。
- 公网检查通过：有效 HTTPS、旧入口跳转、资源模板、页面和静态资源与发布版一致、后台登录/退出、权限隔离、路径限定的 Secure/HttpOnly/SameSite=Lax Cookie、原参与者重复登录仍为同一 Team；非法配置和导入不改变线上数据。生产未配置公共入口时显示明确提示，不分配资源。
- 公网 Chrome 桌面 1365×768、手机视口 390×844 截图已查看，DPR 1，无横向溢出、无页面脚本错误。查看 [桌面入口](../output/playwright/production-v2/entry-desktop.png)、[手机入口](../output/playwright/production-v2/entry-mobile.png)、[桌面后台](../output/playwright/production-v2/staff-desktop.png)、[手机后台](../output/playwright/production-v2/staff-mobile.png)、[浏览器运行信息](../output/playwright/production-v2/verification.json)。这是视口模拟，未替代真实手机验收。
- 发布记录：[production.json](../output/release-verification/production.json)；部署与回退：[部署说明](../deploy/README.md)。正式资源领取和外部 Workshop / 5 agents / 比赛全流程仍待真实资料及现场验收。

以下保留此前上线与联调历史，历史阶段的“未实现”“未切换”不代表当前状态。

## 首次线上切换与导入讨论（历史）

- 线上镜像 `afc-workbench-mvp:6d461b8d1935`；原 Caddy 容器、域名、配置及旧数据卷保持不变，旧库一致性备份已保存到主机外。新库 `agentic-football-minimal-data`，无迁移。
- 实际公网 HTTPS、后台登录/退出、Secure/HttpOnly/SameSite=Lax Cookie、Host/Origin 与权限边界检查通过。浏览器使用既有测试邮箱 `REDACTED` 验证直入、退出重入同一 Team 和空库存。桌面 1365×768、手机 390×844 截图已查看。
- 新库完整性检查通过，核查时 1 位参与者、0 份资源。未导入测试 Code；真实资源领取、外部 Workshop/比赛和现场网络仍待验证。
- 为避免旧站覆盖新版，旧仓库 `FEEDBACK_HOSTED_DEPLOY_ENABLED=false`，测试工作流保留。部署和回退操作见 [部署说明](../deploy/README.md)；证据见 [production.json](../output/release-verification/production.json)。
- 当时确认 Workshop URL、Event Code、Player Portal URL 都是公共配置，容量与 Team Code 数量一致。后续单列导入与统一库存已经实现并发布，见本报告顶部与 CSV 导入测试。

以下为上线前准备与历史联调记录，其中“未切换线上”描述当时状态。

## 10 月 17 日活动部署准备

- 活动：深圳Community Day workshop，2026-10-17 下午，总人数未定、持续登录且并发不超过 20；旧数据保留不迁移，教程未完成。
- 候选模式：`AUTH_MODE=email`，自填邮箱直接领取。OTP 模式禁用这个直入接口；email 模式禁用 OTP 发码接口，工作人员仍需独立密码。
- 最新检查：Node **38/38**、既有 OTP 浏览器回归 **7/7**、语法检查通过。新增覆盖模式隔离、20 并发、一人一队、重复领取、生产配置、Host/Origin 与限流。以下初版表格中的 OTP 强身份结论不适用于 email 模式。
- 容器：本机 Docker 上运行 **linux/amd64 + Node 24 + 真实 SQLite + production 模式**，非 root、只读根文件系统、独立数据卷。20 个同时进入请求返回 20 个独立 Team 和资源；完成标记、队伍和资源在重启后保持，旧 Cookie 失效。SQLite 备份 API、备份完整性与行数检查通过。证据：[容器结果](../output/release-verification/container.json)。这不是 Lightsail 容量压测。
- 配置合并：保留原 Caddy 服务、80/443 与 Docker 网络，app 不新增公网端口；新版独立卷，不复用旧数据库。原线上镜像和配置仅只读核对。
- 新入口浏览器实测：同一候选镜像以本地 HTTP 预览运行；填写邮箱直接领取、退出后同邮箱取回同一 Team/资源、空教程隐藏。桌面 1365×768 双栏、手机 390×844 单列，DPR 1，无横向溢出。截图已查看：[邮箱入口](../output/playwright/email-entry/entry-desktop.png)、[手机入口](../output/playwright/email-entry/entry-mobile.png)、[桌面资源](../output/playwright/email-entry/participant-desktop.png)、[手机资源](../output/playwright/email-entry/participant-mobile.png)；[运行信息](../output/release-verification/browser.json)。预览资料均为本地占位，不能用于活动。
- 桌面反馈闭环：用户指出页面像手机页、随后指出登录区域居中不佳。实际截图确认原页固定 480px；首次加宽后仍贴顶、底部留白过多。修正为桌面资源双栏、登录区域最大 920px 且上下左右居中，窄屏按单列显示。另验证 1920×1080、768×1024、1024×500；短登录页中心偏差小于 1px。已查看修正后的实际截图并重跑 7 项浏览器回归；最终观感待用户确认。
- SES：工单 **179196145500545** 已创建，未批准。API 显示 DENIED，自动工单邮件要求补充信息而非给出最终决定。Support API 因当前支持计划不可用，控制台需登录；尚未提交补充说明。用户随后选择无 OTP 保底，此审批不再阻塞 email 模式。
- 未完成：真实资源 CSV、正式教程链接（可空）、现场网络验证与明确线上切换授权。镜像/源码中不携带本地密码、资源数据或 AWS 管理凭据。

部署与回退步骤见 [部署说明](../deploy/README.md)。下文保留此前 demo 和真实 OTP 的验证范围。

最新本地部署包：[afc-minimal-6d461b8d1935.tar.gz](../output/releases/afc-minimal-6d461b8d1935.tar.gz)，配套清单与验证位于同名目录。此前 `71db7131caf5` 包已被此版替代；新包包含桌面及居中修正，未上传线上。

## 可以演示的结果

参与者登录后自动创建或恢复个人 Team 并领取资源；资源页显示 Workshop 入口、所需 Event Code、Player Portal 入口与独立 Team Code，以及教程外链。工作人员在一个页面导入 CSV、按邮箱搜索、查看资源并勾选或取消完成。组队、赛事、手动分配/回收和大屏的代码、页面与接口已移除。

启动方式和逐步演示见 [README](../README.md)。当前演示地址为 [参与者资源页](http://localhost:4380/) 与 [工作人员后台](http://localhost:4380/admin)，后台测试密码 `demo-staff`。测试验证码显示在页面；两份初始资源和所有外部入口均为虚构演示数据。

初版测试 OTP 演示的源码标识：`9aa1bf0a2437`（内容摘要，不是 Git 提交；后续真实 OTP 改动不包含在该摘要内）。另用 Playwright CLI 在实际演示服务 `localhost:4380` 登录 `lin@example.test`，确认已自动领到 `TEAM-DEMO-01`。真实邮件服务另在 `localhost:4381` 运行，结果见下文。

## 已执行的检查

| 检查项 | 结果与证据 |
| --- | --- |
| V01 邮箱 OTP 与身份 | **测试替身检查通过，真实邮件已完成收信与登录。** 本地模拟覆盖错误、过期、重放、冷却、次数限制、更换邮箱；真实验证覆盖情况单独记录如下。只采用挑战验证结果创建身份，验证前不占资源。 |
| V02 一人一队一份资源 | 通过。邮箱规范化、重复登录、双会话重复请求不重建或换资源；数据库约束拒绝共享 Team 和跨活动关联；GET 不领取。 |
| V03 库存与失败恢复 | 通过。两个独立 HTTP 会话并发请求最后一份资源，只分给一人；补充库存后复用原 Team。注入事务失败，不留下半份分配；验证成功后的领取失败保留会话供重试。 |
| V04 权限 | 通过。匿名、两名参与者和工作人员的真实 API 检查；伪造邮箱/Team ID 不能越权，参与者无法操作后台。退出、会话过期及重启后旧会话失效；延迟响应不能在退出后恢复资源页面。 |
| V05 资源入口 | 通过。浏览器验证两种 Workshop 形式、Team Code 复制及剪贴板值、复制失败提示；平台和教程打开新标签页并保留原页。目标为本地占位页，未验证真实平台权限或教程内容。 |
| V06 CSV | 通过。含引号、可选空值、40 份资源；按实际行号报错；重复 ID/外部 Team、危险 URL、已分配数据改动均拒绝，整批回滚。相同资源跳过，未发放资源可更正。 |
| V07 完成确认 | 通过。邮箱过滤、行内查看、勾选/取消、刷新持久化、重复确认时间不变；无资源不能确认。保存失败恢复、响应丢失回读、其他行可用、旧刷新不覆盖新保存结果，键盘焦点可继续使用。 |
| V08 重启 | 通过。临时文件 SQLite 中保存领取与完成记录，关闭服务及数据库后重新打开；重新登录取回原数据。另验证旧版数据库被拒绝且文件字节不变。 |
| V09 页面 | **浏览器与布局检查通过，独立人工试用待进行。** 1365×768、390×844，长邮箱/Code 不横向溢出；加载、无库存、请求失败、空名单、无匹配和登录失效有不同表现。名单读取失败后继续搜索仍保留错误提示。 |
| V10 范围 | 通过。旧页面、脚本、API 无法访问；旧赛事测试已替换为本版回归。 |

最终命令结果：`npm test` **31/31 通过**（原有 21 项及新增 10 项 Cognito provider 检查）；`npm run test:e2e` **7/7 通过**；`npm run lint` 通过。Node 为本机 v25.9.0，浏览器为本机 Chrome，后端是真实 Node 与 SQLite。自动化使用测试 OTP 或 SDK 响应替身，不发送邮件；真实云端验证单独记录如下。

并发结果适用于已确认的单 Node 进程方案；未做多进程部署或容量压测。手机结果是 Chrome 390 px 视口检查，未进行真实手机浏览器兼容性测试。

## 截图与实际操作证据

截图旁的 JSON 保存实际视口、URL、角色和测试环境。已查看截图确认完整 Code 换行、两张资源卡、后台表格/手机卡片及详情展开。

- [参与者桌面截图](../output/minimal-demo/participant-desktop.png) · [运行信息](../output/minimal-demo/participant-desktop.json)
- [工作人员桌面截图](../output/minimal-demo/staff-desktop.png) · [运行信息](../output/minimal-demo/staff-desktop.json)
- [参与者手机截图](../output/minimal-demo/participant-mobile.png) · [运行信息](../output/minimal-demo/participant-mobile.json)
- [工作人员手机截图](../output/minimal-demo/staff-mobile.png) · [运行信息](../output/minimal-demo/staff-mobile.json)

这些截图和脚本证明浏览器操作及显示结果，不替代用户对体验的最终确认。

## 发现问题后的修正

| 问题 | 修正和复验 |
| --- | --- |
| 输入六个汉字作为验证码时，恒时比较因字节长度不同抛异常 | 先比较字节长度，再进行校验；加入相应用例，返回正常的验证码错误（历史问题 03，相关回归在 `tests/domain/otp.test.js`）。 |
| 代码检查发现后台旧刷新可能覆盖新保存、名单错误可能被搜索抹掉 | 按行版本保护修改，错误保留到成功读取；延迟响应、失败后搜索及完成勾选均通过浏览器复验（历史问题 04，相关回归在 E2E 用例）。 |
| 首轮 HTTP 运行受沙箱监听端口限制 | 获准在本机启动临时测试服务后重跑，全部通过。 |
| 浏览器用例过早读取测试验证码；相邻用例复用邮箱触发正常冷却 | 等待验证码响应和按钮恢复，使用独立测试邮箱；完整重跑 7 项通过。此项是测试时序问题。 |

历史未解决项包括真实邮件、外部平台与生产环境验证，目前仍以实际部署和活动验证为准。每次修正都先核对失败场景，再进行相关检查；候选 demo 最后跑完整浏览器流程。

## 真实邮件联调：2026-10-14

本次新增一个 Cognito User Pool 和一个无密钥 App Client，复用 SES 原有身份；没有新增 Lambda、负载均衡器或服务器。发件和测试邮箱均保持 `REDACTED`。

| 配置 | 本次实际值 |
| --- | --- |
| AWS 区域 | `us-east-1` |
| User Pool | `REDACTED`，`afc-workbench-local-email-otp`，Essentials |
| App Client | `REDACTED`，无 secret，`ALLOW_USER_AUTH` |
| 登录因素 | Pool 为 `PASSWORD` + `EMAIL_OTP`；网站仅发邮件验证码，不设置密码 |
| 邮件 | SES `DEVELOPER`，现有已验证 Gmail identity，MFA 关闭 |
| SES 账户 | 沙箱；查询时 200 封/24 小时、1 封/秒，不申请生产访问 |
| 本地服务 | `http://localhost:4381/`，独立 SQLite，应用不使用 AWS 管理凭据 |

实际已验证：

- 14:32 首封确认邮件送达 Gmail 收件箱；人工提交时本地挑战已过 5 分钟，正确返回过期提示，没有创建本地参与者或占用资源。
- 14:42 重新发送，收到原生 `EMAIL_OTP` 认证邮件；人工提供验证码后，真实 Cognito 验证与 `GetUser` 邮箱核实通过，HTTP 200。数据库产生一个 Participant、一个 Team，领取 `otp-local-01`。
- 已重启本地进程，旧 Cookie 查询 `/api/me` 返回 401；SQLite 保留原数据。
- 14:49 再次收到登录邮件，先输入一个不同的验证码返回 401，再输入正确验证码返回 200。重启前后的 Participant、Team 和 Resource ID 完全一致；重复提交同一个已用挑战返回 401。
- 请求验证码的实际响应只有 `challengeId`、`email`、`retryAfterSeconds`，不含验证码或 AWS token。
- 登录后只读核查：Cognito 用户为 `CONFIRMED` 且 `email_verified=true`；本地仍只有一个参与者、一个 Team、一份资源。非允许测试邮箱请求返回 403，参与者访问后台 API 返回 403。

首次确认邮件过期后，本次实际走了重新请求 `EMAIL_OTP` 的恢复路径。全新邮箱“不重发、直接确认第一封邮件并自动登录”的分支目前由 SDK 替身测试覆盖，尚未单独完成真实邮件验收。

真实浏览器截图：[首次登录资源页](../output/playwright/real-otp/participant-first-login.png)、[重启后再次登录](../output/playwright/real-otp/participant-returning-login.png)，同目录 JSON 保存运行信息。实际视口 1200×919、DPR 1、URL `http://localhost:4381/`，参与者角色，本机 Chrome + Node/SQLite + 真实 Cognito/SES；截图已人工查看。证据等级为浏览器端到端执行及页面截图，不包含外部 Workshop/比赛。

运行配置保存在被忽略的 `.env.local-otp`，随机后台密码不写入报告。资源和教程都是指向 4380 演示页的占位资料。AWS token、验证码和 Cookie 不写入验证产物。

首封 Gmail 的实际邮件头中 SPF、DKIM 通过，`header.from=gmail.com` 的 DMARC 未通过，但此封仍进入收件箱。这是本次投递观察，不能推断其他邮箱的送达表现；按用户要求保持原发件地址。

## 尚未验证的部分

1. **公开活动的邮件投递与容量。** 当前只验证指定 Gmail，SES 仍在沙箱；其他邮箱、现场网络、批量发送、公开端点防滥用及正式 HTTPS Cookie 配置尚未验收。全新邮箱第一封确认邮件直接登录也需补一次真实验证。
2. **真实 Workshop 与 Player Portal 全流程。** 需有效活动资源，实际部署并配置 5 个 agents、完整跑一场人机对战，再由工作人员确认。当前只验证入口、Code 和人工标记。
3. **独立人员试用与用户体验确认。** 需一位未参与设计的试用者和一位工作人员按闭环操作，记录需要解释或容易误操作的位置，修正后重走。

原数据库未迁移，线上网站未部署；本次确已创建最小 Cognito 资源并发送真实邮件。当前交付为本地真实邮件联调，真实活动全流程仍未验收。


## 2026-10-17 两列 CSV 与补充教程

最新验证：Node 52/52，浏览器 9/9，JavaScript 语法检查通过。初次本机集成测试因沙箱禁止监听端口失败，放开本机测试服务权限后完整通过，无产品失败遗留。

- 单 CSV 混合三个 Workshop URL，自动创建/复用，多个 Code 可对应同一 URL，无需预选入口；相同绑定重复导入跳过，异 URL 同 Code 整批拒绝且不残留新入口。
- 参与者按资源取得正确链接，Event Code 按需显示；手机与桌面页面顺序为 Workshop → 可选补充教程 → Player Portal。
- 后台填写教程、保存、参与者刷新可见；新标签页打开，清空后隐藏。刷新和导入不会覆盖未保存编辑。
- 生产模式 linux/amd64 容器用 20 个并发邮箱领取，得到 20 个不同 Team/资源；重启保留身份、完成状态、Workshop 绑定及后台教程 URL；旧 session 失效。
- 真实线上 v2 一致备份已下载，副本升级 v3 后 1 位参与者与原 Team 保留，0 资源，完整性与外键通过。非空库存迁移由迁移测试覆盖。
- 截图：`output/playwright/minimal-demo/`；机器记录：`output/release-verification/{browser,container,migration}.json`。线上发布验证另记于 `production.json`。

待真实活动验证：正式 Workshop URL 与 Team Code、正式教程（包括飞书访问权限）、Workshop 内 5 个 agents 部署和 Player Portal 对战。未将测试链接或 Code 导入生产。

2026-10-17 上线验证完成：发布 c4cab4d45521，真实 Lightsail 迁移及最终备份校验通过；公网 API 检查与 5 张实际浏览器截图通过，无页面 JS 错误。原参与者和 Team 保留，正式入口与库存仍待活动资料。
