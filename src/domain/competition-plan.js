import { ValidationError } from './errors.js';

function nextPowerOfTwo(value) {
  let result = 1;
  while (result < value) result *= 2;
  return result;
}

export function validateCompetitionRules(rules) {
  const qualifiers = rules.qualifiersPerGroup;
  if (!Number.isInteger(qualifiers) || qualifiers < 1 || (qualifiers & (qualifiers - 1)) !== 0) {
    throw new ValidationError('competition.qualifiersPerGroup 必须是 2 的幂（1、2、4 或 8），以保证淘汰赛队伍数是 2 的幂');
  }
}

export function competitionPlan(rules, teamCount) {
  if (!Number.isInteger(teamCount) || teamCount < rules.minTeams || teamCount > rules.maxTeams) {
    throw new ValidationError(`参赛队伍须为 ${rules.minTeams}–${rules.maxTeams} 支`);
  }
  const groupCount = nextPowerOfTwo(Math.ceil(teamCount / rules.maxTeamsPerGroup));
  const minGroupSize = Math.floor(teamCount / groupCount);
  const maxGroupSize = Math.ceil(teamCount / groupCount);
  const minRequired = Math.max(2, rules.qualifiersPerGroup);
  if (minGroupSize < minRequired) {
    throw new ValidationError(`当前规则下 ${teamCount} 支队伍会分成 ${groupCount} 组，最少组只有 ${minGroupSize} 队；每组至少需要 ${minRequired} 队，请调整队伍数、每组最多队数或每组晋级数`);
  }
  const totalQualifiers = groupCount * rules.qualifiersPerGroup;
  if (totalQualifiers < 2 || (totalQualifiers & (totalQualifiers - 1)) !== 0) {
    throw new ValidationError('每组晋级数与小组数之积必须是大于等于 2 的 2 的幂，才能生成完整淘汰赛');
  }
  return { groupCount, qualifiersPerGroup: rules.qualifiersPerGroup, totalQualifiers, minGroupSize, maxGroupSize };
}

export function hasValidCompetitionPlan(rules) {
  for (let teamCount = rules.minTeams; teamCount <= rules.maxTeams; teamCount += 1) {
    try { competitionPlan(rules, teamCount); return true; } catch { /* try the next allowed team count */ }
  }
  return false;
}

export function knockoutFirstRound(qualifiers) {
  if (!Array.isArray(qualifiers) || qualifiers.length < 2 || (qualifiers.length & (qualifiers.length - 1)) !== 0) {
    throw new ValidationError('淘汰赛晋级队伍数量必须是大于等于 2 的 2 的幂');
  }
  const pairings = [];
  for (let index = 0; index < qualifiers.length / 2; index += 1) {
    pairings.push([qualifiers[index], qualifiers[qualifiers.length - 1 - index]]);
  }
  return pairings;
}
