import { describe, expect, it } from 'vite-plus/test';
import { manifest, PERMISSIONS } from '#/core.ts';

const permissionsOf = (key: string) => {
  const found = manifest.permissionSets.find((each) => each.key === key);

  if (!found) throw new Error(`No permission set "${key}"`);

  return found.permissions;
};

// Core refuses the whole manifest when a set names a permission it doesn't declare.
describe('permission sets', () => {
  it('name only declared permissions, each key once', () => {
    const declared = manifest.permissions.map((permission) => permission.action);

    for (const each of manifest.permissionSets) {
      expect(declared).toEqual(expect.arrayContaining(each.permissions));
    }

    const keys = manifest.permissionSets.map((each) => each.key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it('grow from viewer to member to team lead to admin', () => {
    const [viewer, member, lead, admin] = ['viewer', 'member', 'lead', 'admin'].map(permissionsOf);

    expect(member).toEqual(expect.arrayContaining(viewer ?? []));
    expect(lead).toEqual(expect.arrayContaining(member ?? []));
    expect(admin).toEqual(expect.arrayContaining(lead ?? []));
    expect(viewer).not.toContain(PERMISSIONS.taskCreate);
    expect(member).not.toContain(PERMISSIONS.taskRemove);
    expect(lead).not.toContain(PERMISSIONS.teamRemove);
    expect(admin).toEqual(expect.arrayContaining(Object.values(PERMISSIONS)));
  });
});
