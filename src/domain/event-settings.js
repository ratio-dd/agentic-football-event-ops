import { ValidationError } from './errors.js';
import { eventView, updateEventResourcesWithinTransaction } from './event.js';
import { getEventConfig, updateEventConfigWithinTransaction } from '../config/event-config.js';
import { withTransaction } from '../db/transaction.js';

export function eventSettingsView(db, eventId) {
  const config = getEventConfig(db, eventId);
  const event = eventView(db, eventId);
  return {
    config,
    resources: {
      workshops: event.workshops,
      gamePortalUrl: event.gamePortalUrl,
      tutorialUrl: event.tutorialUrl,
      resourcesReady: event.resourcesReady,
    },
  };
}

export function updateEventSettings(db, eventId, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ValidationError('活动设置格式不正确');
  rejectUnknownSettings(input);
  if (input.config === undefined && input.resources === undefined) throw new ValidationError('没有可保存的活动设置');
  return withTransaction(db, () => {
    if (input.config !== undefined) updateEventConfigWithinTransaction(db, eventId, input.config);
    if (input.resources !== undefined) updateEventResourcesWithinTransaction(db, eventId, input.resources);
    return eventSettingsView(db, eventId);
  });
}

function rejectUnknownSettings(input) {
  const unknown = Object.keys(input).find(key => !['config', 'resources'].includes(key));
  if (unknown) throw new ValidationError(`活动设置包含未知配置：${unknown}`);
  if (input.config !== undefined && (!input.config || typeof input.config !== 'object' || Array.isArray(input.config))) throw new ValidationError('config 配置格式不正确');
  if (input.resources !== undefined && (!input.resources || typeof input.resources !== 'object' || Array.isArray(input.resources))) throw new ValidationError('resources 配置格式不正确');
}
