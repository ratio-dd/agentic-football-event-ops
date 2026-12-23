# Security Policy

AFC Workbench 处理参与者邮箱、工作人员后台会话、活动配置和 Team Code。可能导致未授权访问、资源泄露、状态破坏或部署接管的问题，请私下报告。

项目处于 `0.1.x` 阶段，没有声称通过独立安全审计，也不提供固定响应或修复 SLA。

## 私下报告漏洞

请优先使用 GitHub 仓库的 **Security** 页面，通过 **Report a vulnerability** 创建私有报告：

- [GitHub Security Advisories 私有报告入口](https://github.com/ratio-dd/agentic-football-event-ops/security/advisories/new)

不要公开提交 Issue、Discussion 或 Pull Request，也不要在提交信息或社交媒体中披露漏洞细节。

报告中请尽量提供：

- 受影响版本/提交、部署模式和配置假设；
- 影响范围，以及攻击者需要的角色、网络位置或已有权限；
- 最小复现步骤、预期结果和脱敏日志；
- 是否已观察到真实数据或凭证暴露。

不要为证明问题访问不属于你的参与者数据、使用真实 Code、破坏活动状态或攻击正在运行的环境。

## 重点风险

- `AUTH_MODE=email`：参与者自填邮箱即可领取或恢复资源，不验证邮箱归属；知道他人邮箱即可取回其资源。该模式必须显式开启，正式部署应评估是否改用 Cognito 邮件 OTP。
- 认证与会话：OTP 挑战、Cookie 会话、工作人员密码和角色边界。
- 资源导入与分配：CSV 校验、并发领取、重复 Code、库存与完成标记一致性。
- 部署与配置：环境文件、数据库备份、容器与反向代理配置、凭证和日志不得提交到仓库。
