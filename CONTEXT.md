# Operator Workbench MVP

为活动参与者发放 Workshop 和 Player Portal 访问资源，并供工作人员确认体验完成情况的工具。以下术语适用于本项目；外部平台的操作和比赛由对应平台负责。

## Language

**Event（活动）**：一次 Workshop 活动，是参与者、队伍和资源的共同归属。
_Avoid_：Competition、锦标赛

**Participant（参与者）**：以邮箱标记识别的活动参与者，必须属于一支队伍。Cognito 模式会验证邮箱归属；2026-10-17 活动备用的 email 模式使用参与者自填邮箱，不代表归属已经验证。
_Avoid_：Player、球员（球员指 agent）

**Team（队伍）**：Workbench 中的本地队伍，登录时先为每位参与者创建单人队；工作人员可把成员移入其他队伍、拆分或把多人队拆为单人队。每支队伍至少有一名参与者，成员共用该队伍的一份资源。
_Avoid_：个人独占队伍、无上限共享资源

**Resource（资源）**：一支队伍使用的活动访问资料，由该队伍独占的 Team Code、与该 Code 绑定的 Workshop 入口及活动公共 Player Portal 入口组成。库存份数按 Team Code 计算，不另外维护 Workshop 库存；合并后多余队伍的资源释放回库存。
_Avoid_：AWS 账号、单个 Code（都不能代表整份资源）、每人多份资源

**Workshop 入口**：一组 Workshop URL 与可选 Event Code，可被多个个人资源复用。同一活动可有多个入口，每个 Team Code 固定对应其中一个。
_Avoid_：全活动唯一 Workshop、独占 Workshop 链接

**Event Code**：进入指定 Workshop 所需的访问码，使用同一 Workshop 入口的人可以共用；可以已包含在 URL 中，也可以手动填写，它不是个人库存。
_Avoid_：Team Code

**Player Portal Team**：外部 Player Portal 中的球队，由参与队伍配置其自行创建和部署的 5 个 agent 球员。领取资源后，Workbench 中的队伍对应到这支外部球队。
_Avoid_：Workbench 自动建队（不表示创建外部球队）

**Team Code**：进入 Player Portal Team 的访问码，由活动准备的资源提供，同队成员共用，参与者在 Player Portal 手动输入。本地队伍编号不能代替 Team Code。
_Avoid_：本地队伍编号、Event Code

**参赛确认（Qualification）**：队伍已有资源后，由工作人员确认其进入比赛候选范围；冻结名单前可取消。
_Avoid_：报名成功、已领取资源（都不等于确认参赛）

**参赛名单冻结（Frozen roster）**：工作人员选定的已确认参赛队伍；默认 4–32 支，实际最少/最多队伍数由活动配置 `competition.minTeams`/`maxTeams` 控制（默认值见 `src/config/event-config.js`）。冻结期间队伍成员不可变更，赛程生成前可解除冻结；作废赛程也会解除冻结。

**小组赛 / 淘汰赛（Group / Knockout）**：可选的赛程阶段。小组赛按每组最多 `maxTeamsPerGroup` 队分组单循环积分，每组前 `qualifiersPerGroup` 名晋级；默认每组最多 4 队、前 2 名晋级，实际由活动配置控制。淘汰赛单场决胜，不允许平局，半决赛后产生冠亚军决赛和三四名决赛。配置保存、冻结名单和生成赛程共用 `src/domain/competition-plan.js` 的分组与晋级不变量。
_Avoid_：所有活动都必须比赛

**公开大屏（Display）**：`/display` 的只读现场展示页，按 5 秒刷新活动名、小组积分、本轮赛果与淘汰赛对阵图；不含工作人员操作或参与者个人资源。
_Avoid_：工作人员后台、参与者资源页

**完成确认**：工作人员确认参与者已部署并配置 5 个 agents、完整跑完一场人机对战后作出的标记；无需获胜，人人对战为可选体验。比赛赛果与完成确认是两件事。
_Avoid_：赛事报名、教程进度、外部系统打卡
