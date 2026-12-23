# Operator Workbench MVP

为活动参与者发放 Workshop 和 Player Portal 访问资源，并供工作人员确认体验完成情况的工具。以下术语适用于本项目；外部平台的操作和比赛由对应平台负责。

## Language

**Event（活动）**：一次 Workshop 活动，是参与者、个人队伍和资源的共同归属。
_Avoid_：Competition、锦标赛

**Participant（参与者）**：以邮箱标记识别的活动参与者；每位参与者拥有自己的个人队伍。Cognito 模式会验证邮箱归属；2026-10-17 活动备用的 email 模式使用参与者自填邮箱，不代表归属已经验证。
_Avoid_：Player、球员（球员指 agent）

**Team（个人队伍）**：Workbench 中为一位参与者自动建立的队伍，承接他领取的资源。每队只有一位参与者，不存在多人组队或合并。
_Avoid_：多人小组、共享队伍

**Resource（资源）**：一位参与者使用的活动访问资料，由个人独占的 Team Code、与该 Code 绑定的 Workshop 入口及活动公共 Player Portal 入口组成。库存份数按 Team Code 计算，不另外维护 Workshop 库存。
_Avoid_：AWS 账号、单个 Code（都不能代表整份资源）

**Workshop 入口**：一组 Workshop URL 与可选 Event Code，可被多个个人资源复用。同一活动可有多个入口，每个 Team Code 固定对应其中一个。
_Avoid_：全活动唯一 Workshop、独占 Workshop 链接

**Event Code**：进入指定 Workshop 所需的访问码，使用同一 Workshop 入口的人可以共用；可以已包含在 URL 中，也可以手动填写，它不是个人库存。
_Avoid_：Team Code

**Player Portal Team**：外部 Player Portal 中的球队，由一位参与者配置其自行创建和部署的 5 个 agent 球员。领取资源后，Workbench 中的个人队伍对应到这支外部球队。
_Avoid_：Workbench 自动建队（不表示创建外部球队）

**Team Code**：进入 Player Portal Team 的访问码，由活动准备的资源提供，参与者在 Player Portal 手动输入。本地个人队伍编号不能代替 Team Code。
_Avoid_：本地队伍编号、Event Code

**完成确认**：工作人员确认参与者已部署并配置 5 个 agents、完整跑完一场人机对战后作出的标记；无需获胜，人人对战为可选体验。
_Avoid_：赛事报名、教程进度、外部系统打卡
