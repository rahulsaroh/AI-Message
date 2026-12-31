import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_GROUP_NAME_LENGTH,
  createCustomGroup,
  removeCustomGroup,
  renameCustomGroup,
  validateGroupName,
} from './customGroups';
import { getCategoryLabel, isCustomGroupId } from './classifier';
import { countUnreadByCategory } from './threadHelpers';
import type { CustomGroup, MessageThread } from '../types';

test('validateGroupName rejects empty, reserved, too-long, and duplicate names', () => {
  const existing: CustomGroup[] = [{ id: 'custom:work', name: 'Work', createdAt: 1 }];
  assert.ok(validateGroupName('   ', existing));
  assert.ok(validateGroupName('a'.repeat(MAX_GROUP_NAME_LENGTH + 1), existing));
  assert.ok(validateGroupName('Family', existing));
  assert.ok(validateGroupName('banks', existing));
  assert.ok(validateGroupName('work', existing));
  assert.ok(validateGroupName('Archived', existing));
  assert.equal(validateGroupName('work', existing, 'custom:work'), null);
  assert.equal(validateGroupName('Travel', existing), null);
});

test('createCustomGroup generates unique slugs and supports rename and delete', () => {
  const g1 = createCustomGroup('Work Alerts', [], 100);
  assert.equal(g1.id, 'custom:work-alerts');
  assert.equal(g1.name, 'Work Alerts');
  assert.equal(isCustomGroupId(g1.id), true);

  const g2 = createCustomGroup('Work Alerts', [g1], 200);
  assert.equal(g2.id, 'custom:work-alerts-2');

  const g3 = createCustomGroup('!!!', [g1, g2], 300);
  assert.equal(g3.id, 'custom:group');

  const renamed = renameCustomGroup([g1, g2], g1.id, '  Office   Team ');
  assert.equal(renamed[0].name, 'Office Team');
  assert.equal(renamed[0].id, g1.id);

  assert.equal(getCategoryLabel(g1.id, renamed), 'Office Team');
  assert.equal(getCategoryLabel('custom:missing', renamed), 'Custom group');
  assert.equal(getCategoryLabel('otp', renamed), 'OTP');

  const afterRemove = removeCustomGroup(renamed, g1.id);
  assert.deepEqual(
    afterRemove.map((g) => g.id),
    [g2.id]
  );
});

test('countUnreadByCategory counts threads in custom groups accurately', () => {
  const threads: MessageThread[] = [
    {
      id: 't1',
      senderName: 'Boss',
      senderHandle: '+14155550001',
      channel: 'sms',
      category: 'custom:work',
      classificationReason: 'rule',
      unreadCount: 1,
      messages: [],
    },
    {
      id: 't2',
      senderName: 'HR',
      senderHandle: '+14155550002',
      channel: 'sms',
      category: 'custom:work',
      archived: true,
      classificationReason: 'rule',
      unreadCount: 0,
      messages: [],
    },
  ];
  const counts = countUnreadByCategory(threads);
  assert.equal(counts.all, 1);
  assert.equal(counts['custom:work'], 1);
});
