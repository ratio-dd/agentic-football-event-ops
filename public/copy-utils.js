export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

export function resolveCopyText(text, config, vars = {}) {
  if (typeof text !== 'string' || !config) return '';
  const tokens = {
    workshop: config.labels.workshop, portal: config.labels.portal, teamCode: config.labels.teamCode,
    eventCode: config.labels.eventCode, tutorial: config.labels.tutorial, resource: config.labels.resource,
    team: config.labels.team, staff: config.labels.staff, brand: config.brand.name,
  };
  return text.replace(/\{(\w+)\}/g, (match, key) => vars[key] ?? tokens[key] ?? match);
}
