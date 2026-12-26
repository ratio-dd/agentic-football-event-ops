# Contributing to AFC Workbench

感谢你参与 AFC Workbench。当前代码已实现：参与者用邮箱领取 Workshop 与 Player Portal 资源；工作人员导入资源、按邮箱查找并确认完成、管理队伍；参赛确认、小组赛、积分、淘汰赛；公开只读大屏；以及活动品牌、术语、文案、主题色、功能开关与比赛规则配置。

贡献必须明确是在修复或完善当前行为，还是在讨论 roadmap；不要把尚未实现的规划能力写成已经实现。当前能力与配置默认值以 `README.md`、`src/config/event-config.js` 和 `CONTEXT.md` 为准。

## 本地设置

前置条件：

- Node.js 24 或更新版本；
- npm；
- 本地 Playwright E2E 默认使用 macOS 安装的 Google Chrome；CI 使用 Playwright 管理的 Chromium。

安装依赖并启动演示（测试 OTP 模式，仅用于本地）：

```bash
npm ci
npm run demo
```

- 参与者入口：`http://localhost:4380/`
- 工作人员入口：`http://localhost:4380/staff`，演示密码 `demo-staff`

演示只监听 `127.0.0.1`，会写入 `.local-data/minimal-demo-v2.db`。不要提交 `.local-data/`、真实数据库、备份、`.env*` 私有配置、真实邮箱或任何 Code。

## 验证改动

新检出先运行 `npm ci`。提交前完整运行：

```bash
npm run lint
npm test
npm run test:e2e
```

三条检查全绿前不得报告 PR 可合并；未运行的检查必须注明 `NOT RUN` 和原因。`npm test` 覆盖领域逻辑、HTTP 接口、权限、并发领取、CSV 导入、配置与重启恢复；`npm run test:e2e` 使用真实前后端覆盖桌面和窄屏页面，并使用每次运行独立的临时 SQLite 数据库。自动测试通过不等于真实生产环境、Cognito 真实邮件或外部平台流程已经验证。

## Pull Request 范围

保持 PR 小而可审阅，并围绕一个明确问题。PR 描述应包含：

- 问题、用户影响和本次范围；
- 当前行为与期望行为；
- 关键实现取舍，以及对参与者、工作人员、数据或部署边界的影响；
- 实际执行的命令与结果；
- 未验证的环境和剩余风险。

不要在功能 PR 中顺带加入新的框架、状态系统、依赖或无关重构。依赖和锁文件变更必须有直接理由。

## 领域约束

- 一个活动内，一个规范化邮箱对应一个 Participant 和一个个人 Team。
- 一份 Resource 最多分配给一个 Team；Team 不得共享一份资源。
- `email` 模式显式启用，不验证邮箱归属；知道别人邮箱即可取回其资源。不得把它描述成身份验证。
- 工作人员接口必须由服务端会话与角色校验保护，隐藏按钮不能代替权限检查。
- CSV 按 `workshop_url,team_code` 两列导入；同一 Code 绑定不同 Workshop 时整批拒绝，不能静默改写已有绑定。
- 状态变更要保持资源归属、库存统计与完成标记一致，避免重复领取或覆盖已有分配。

## 文档与安全

- 命令、Node 版本或能力变化时同步更新 README，并确保命令来自 `package.json` scripts。
- 文档必须区分已实现、已自动测试、已部署和真实活动验证。
- 安全漏洞不要提交公开 Issue 或 Pull Request，按 [`SECURITY.md`](./SECURITY.md) 私下报告。
