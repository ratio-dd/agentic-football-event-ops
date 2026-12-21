const e = (value) => String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const field = (name, label, options) => `<label class="wb-field">${label}<select name="${name}">${options.map(([value, text]) => `<option value="${value}">${text}</option>`).join("")}</select></label>`;
const REBIND_OPEN_KEY = "afc-event-ops-rebind-open";

const brandMark = `<span class="wb-mark" aria-hidden="true"><i></i><i></i><i></i></span>`;
const ballArt = `<svg class="wb-ball" viewBox="0 0 180 180" aria-hidden="true"><defs><radialGradient id="wbBallFill" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#e8ff9c"/><stop offset=".55" stop-color="#c6f36b"/><stop offset="1" stop-color="#7ecb2f"/></radialGradient></defs><circle cx="92" cy="92" r="62" fill="url(#wbBallFill)"/><path d="M92 58l22 16-8 26H78l-8-26z" fill="#0b4534"/><path d="M92 30l-3 28M134 62l-20 12M148 112l-26-12M116 146l-8-26M68 146l8-26M36 112l26-12M50 62l20 12" stroke="#0b4534" stroke-width="7" stroke-linecap="round" fill="none"/><circle cx="48" cy="54" r="34" fill="none" stroke="#c6f36b" stroke-width="1.4" opacity=".55"/><path d="M150 34l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="#d9ff86"/><path d="M26 120l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5z" fill="#8fe03f"/></svg>`;
const iconWorkshop = `<span class="wb-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4M7 10l2 2-2 2M12 14h4"/></svg></span>`;
const iconPortal = `<span class="wb-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 8h10a4 4 0 014 4v2a4 4 0 01-7 2.5L12 15l-2 1.5A4 4 0 013 14v-2a4 4 0 014-4z"/><path d="M8 12h.01M16 12h.01M10 9V7h4v2"/></svg></span>`;

function signed(value) { return Number(value) > 0 ? `+${value}` : String(value ?? 0); }
function knockoutMatchLabel(match) { return match.placement === "final" ? "冠亚军决赛" : match.placement === "third_place" ? "三四名决赛" : `淘汰赛第 ${match.round} 轮`; }
function competitionForTeam(team, tournament) {
  if (!team || team.qualificationStatus !== "ta_qualified") return "";
  if (!tournament) return "";
  const group = tournament.groups.find((candidate) => candidate.standings.some((row) => row.teamId === team.id));
  const standing = group?.standings.find((row) => row.teamId === team.id);
  const matches = [...tournament.matches, ...(tournament.knockoutMatches || [])].filter((match) => match.teamAId === team.id || match.teamBId === team.id);
  const next = matches.find((match) => match.status === "ready");
  const describe = (match) => {
    const opponent = match.teamAId === team.id ? match.teamBLabel : match.teamALabel;
    const score = match.status === "completed" ? `${match.scoreA} : ${match.scoreB}` : match.status === "bye" ? "轮空晋级" : "待进行";
    const stage = match.stage === "group" ? `${match.groupId} 组 · 第 ${match.round || 1} 轮` : knockoutMatchLabel(match);
    return `<li><div><small>${e(stage)}</small><strong>对阵 ${e(opponent)}</strong></div><em>${e(score)}</em></li>`;
  };
  return `<section class="wb-card participant-schedule"><h2>比赛</h2>${standing ? `<div class="participant-standings"><article><span>${e(group.id)} 组</span><strong>积分 ${standing.points}</strong></article><article><span>已赛 ${standing.played}</span><strong>净胜球 ${signed(standing.goalDifference)}</strong></article></div>` : ""}${next ? `<p class="participant-next-match">下一场：${e(next.stage === "group" ? `${next.groupId} 组 · 第 ${next.round || 1} 轮` : knockoutMatchLabel(next))} 对阵 ${e(next.teamAId === team.id ? next.teamBLabel : next.teamALabel)}</p>` : ""}<h3>我的赛程</h3><ul class="ticket-match-list">${matches.map(describe).join("") || "暂无比赛安排。"}</ul></section>`;
}

export function renderParticipant(root, state, api, refresh) {
  const p = state.currentParticipant; const team = state.currentTeam;
  const eventName = e(state.event?.name || "现场活动");
  const registration = `<section class="wb-auth-card"><h2>领取活动资源</h2><p class="wb-auth-lead">输入昵称，领取专属队伍编号和活动入口。</p><form id="register" class="stack"><label>昵称<input name="nickname" maxlength="24" required placeholder="例如：北极熊前锋"></label><div class="wb-more-body">${field("techBackground", "技术背景", [["technical", "偏技术 / 可实操"], ["learning", "正在学习"], ["nontechnical", "非技术背景"]])}${field("workshopExperience", "是否做过 AWS Workshop", [["no", "没有"], ["yes", "做过"]])}</div><button class="wb-primary">完成登记 <span aria-hidden="true">→</span></button></form><details class="ticket-details wb-rebind" ${sessionStorage.getItem(REBIND_OPEN_KEY) === "true" ? "open" : ""}><summary>换手机了？恢复我的状态</summary><form id="rebind" class="stack"><label>原昵称<input name="nickname" maxlength="24" required></label><button class="wb-secondary">恢复绑定</button></form></details><p class="wb-auth-foot">已领取？使用同一昵称即可找回资源</p></section>`;

  const hero = p
    ? `<div class="wb-hero-copy"><span class="wb-hero-kicker">我的活动资源</span><h1>${e(p.nickname)}</h1><p>${eventName}</p></div>${ballArt}`
    : `<div class="wb-hero-copy"><span class="wb-hero-kicker">活动现场</span><h1>Agentic Football</h1><p>${eventName}</p></div>${ballArt}`;

  const teamCard = !team
    ? `<section class="wb-card participant-waiting"><span class="waiting-icon" aria-hidden="true">•••</span><h2>等待工作人员安排队伍</h2><p>请向工作人员报出你的昵称。</p></section>`
    : `<section class="wb-card wb-team-card"><div class="wb-card-head"><span class="ticket-label">队伍编号</span><strong class="team-ticket-number">${e(team.teamNumber)}</strong></div><p class="wb-status-line">✓ 队伍已就绪${team.members.length > 1 ? " · Staff 已合并成员" : ""}</p><ul class="ticket-member-list">${team.members.map((member) => `<li><span class="wb-avatar" aria-hidden="true">${e(String(member.nickname || "?").slice(0, 1))}</span><strong>${e(member.nickname)}</strong></li>`).join("")}</ul></section>
      <section class="wb-card wb-resource-card code-card">
        <div class="wb-resource-block"><div class="wb-resource-head">${iconWorkshop}<div><h2>Workshop</h2><small>Workshop 入口</small></div></div><p class="wb-resource-desc">点击或复制 Workshop 链接到浏览器打开，输入邮箱获得一次性验证码进行 Workshop 注册。</p><div class="wb-code-row"><span class="ticket-label">Workshop 链接</span>${state.event.workshopUrl ? `<button id="copy-workshop-link" type="button" class="wb-copy" aria-label="复制 Workshop 链接">复制</button>` : ""}</div>${state.event.workshopUrl ? `<strong class="wb-code-value wb-url">${e(state.event.workshopUrl)}</strong>` : `<p class="hint">链接待 Staff 配置</p>`}<div class="wb-resource-actions">${state.event.workshopUrl ? `<a class="wb-primary" href="${e(state.event.workshopUrl)}" target="_blank" rel="noreferrer" aria-label="进入 Workshop">打开 Workshop <span aria-hidden="true">↗</span></a>` : `<button type="button" class="wb-primary" disabled>打开 Workshop</button>`}</div></div>
        <div class="wb-resource-block"><div class="wb-resource-head">${iconPortal}<div><h2>Player Portal</h2><small>Game Portal Code</small></div></div><div class="wb-code-row"><span class="ticket-label">Team Code</span>${team.gamePortalCode ? `<button id="copy-game-portal-code" type="button" class="wb-copy" aria-label="复制 Game Portal Code">复制</button>` : ""}</div>${team.gamePortalCode ? `<strong class="wb-code-value ticket-code-secondary">${e(team.gamePortalCode)}</strong>` : `<p class="hint">待工作人员发放。</p>`}<div class="wb-resource-actions"><a class="wb-primary" href="${e(state.event.gamePortalUrl)}" target="_blank" rel="noreferrer" aria-label="进入 Game Portal">打开 Player Portal <span aria-hidden="true">↗</span></a></div><div class="wb-link-row"><button id="copy-portal-link" type="button" class="wb-link-button" aria-label="复制 Game Portal 链接">复制 Game Portal 链接</button></div></div>
      </section>
      <section class="participant-status-strip ${team.qualificationStatus === "ta_qualified" ? "qualified" : "pending"}"><span aria-hidden="true">${team.qualificationStatus === "ta_qualified" ? "✓" : "◌"}</span><div><strong>${team.qualificationStatus === "ta_qualified" ? "已确认参加比赛" : team.gamePortalCode ? "下一步：完成练习赛" : "先完成 Workshop"}</strong><p>${team.qualificationStatus === "ta_qualified" ? state.tournament ? "赛程已公布，请查看下方我的赛程。" : "赛程将在名单冻结后公布。" : team.gamePortalCode ? "在 Game Portal 完成练习赛，再请 TA 确认。" : "Game Portal Code 由工作人员稍后发放。"}</p></div></section>`;

  const schedule = competitionForTeam(team, state.tournament);
  const idStrip = p && team ? `<section class="wb-card wb-identity participant-id-ticket"><svg class="ticket-frame" aria-hidden="true" preserveAspectRatio="none"><path class="ticket-frame-shape"/></svg><div><span class="ticket-label">你的昵称</span><strong class="person-ticket-number">${e(p.nickname)}</strong><small>需要 Staff 协助时直接报出昵称。</small></div></section>` : "";
  const body = p ? `${idStrip}${teamCard}${schedule}` : registration;
  root.innerHTML = `<div class="participant-experience wb-shell"><header class="wb-topbar"><a class="participant-brand wb-brand" href="/" aria-label="${eventName} 参与者首页">${brandMark}<strong>AFC Workbench</strong></a><div class="top-actions participant-top-actions"><span class="wb-role-pill">参与者</span><button type="button" class="text-button" data-feedback>反馈</button><a href="/staff">Staff</a></div></header><p class="notice participant-notice" aria-live="polite"></p><main class="participant-content wb-main"><section class="wb-hero">${hero}</section>${body}</main></div>`;
  const notice = root.querySelector(".notice"); const submit = (selector, handler) => root.querySelector(selector)?.addEventListener("submit", async (event) => { event.preventDefault(); const button = event.target.querySelector("button"); button.disabled = true; try { await handler(new FormData(event.target)); await refresh(); } catch (error) { notice.textContent = error.message; } finally { button.disabled = false; } });
  const copy = async (text, ok, fail) => { try { await navigator.clipboard.writeText(text); notice.textContent = ok; } catch { notice.textContent = fail; } };
  root.querySelector("#copy-workshop-link")?.addEventListener("click", () => copy(state.event.workshopUrl, "Workshop 链接已复制。", "无法自动复制，请长按链接后复制。"));
  root.querySelector("#copy-portal-link")?.addEventListener("click", () => copy(state.event.gamePortalUrl, "Game Portal 链接已复制。", "无法自动复制，请长按链接后复制。"));
  root.querySelector("#copy-game-portal-code")?.addEventListener("click", () => copy(team.gamePortalCode, "Game Portal Code 已复制。", "无法自动复制，请长按 Code 后复制。"));
  root.querySelector(".ticket-details")?.addEventListener("toggle", (event) => { sessionStorage.setItem(REBIND_OPEN_KEY, String(event.currentTarget.open)); });
  submit("#register", (form) => api.register({ nickname: form.get("nickname"), supportProfile: { techBackground: form.get("techBackground") || "technical", workshopExperience: form.get("workshopExperience") || "no" } }));
  submit("#rebind", (form) => api.rebind({ nickname: form.get("nickname") }));
}
