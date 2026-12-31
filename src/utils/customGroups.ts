import { BUILT_IN_CATEGORIES, CATEGORY_LABELS } from './classifier';
import type { CustomGroup, CustomGroupId } from '../types';

export const MAX_GROUP_NAME_LENGTH = 28;

export function normalizeGroupName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function validateGroupName(
  raw: string,
  existing: CustomGroup[],
  excludeId?: CustomGroupId
): string | null {
  const name = normalizeGroupName(raw);
  if (!name) return 'Enter a group name.';
  if (name.length > MAX_GROUP_NAME_LENGTH) {
    return `Group name must be ${MAX_GROUP_NAME_LENGTH} characters or fewer.`;
  }
  const lower = name.toLowerCase();
  const reserved = new Set<string>([
    'all',
    'all inbox',
    'inbox',
    'starred',
    'archived',
    'recycle bin',
    'bin',
    ...BUILT_IN_CATEGORIES.map((id) => CATEGORY_LABELS[id].toLowerCase()),
    ...BUILT_IN_CATEGORIES.map((id) => id.toLowerCase()),
  ]);
  if (reserved.has(lower)) {
    return `“${name}” is already a built-in folder.`;
  }
  const duplicate = existing.some(
    (g) => g.id !== excludeId && normalizeGroupName(g.name).toLowerCase() === lower
  );
  if (duplicate) {
    return `A group named “${name}” already exists.`;
  }
  return null;
}

export function createCustomGroup(
  rawName: string,
  existing: CustomGroup[],
  now: number = Date.now()
): CustomGroup {
  const name = normalizeGroupName(rawName);
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20) || 'group';

  let candidate: CustomGroupId = `custom:${slug}`;
  let suffix = 2;
  const used = new Set(existing.map((g) => g.id));
  while (used.has(candidate)) {
    candidate = `custom:${slug}-${suffix}`;
    suffix += 1;
  }

  return {
    id: candidate,
    name,
    createdAt: now,
  };
}

export function renameCustomGroup(
  groups: CustomGroup[],
  id: CustomGroupId,
  rawName: string
): CustomGroup[] {
  const name = normalizeGroupName(rawName);
  return groups.map((g) => (g.id === id ? { ...g, name } : g));
}

export function removeCustomGroup(groups: CustomGroup[], id: CustomGroupId): CustomGroup[] {
  return groups.filter((g) => g.id !== id);
}
