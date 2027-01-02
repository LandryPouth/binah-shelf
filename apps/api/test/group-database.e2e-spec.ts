import { e2eGroups, groupDatabaseUrl } from './test-database-url.js';

const at = (name: string) => `postgresql://u:p@localhost:5433/${name}?schema=public`;

describe('the suite’s databases, one per parallel group', () => {
  it('group 1 keeps the database given, group 2 has its own, still ending in _test, never another run’s', () => {
    // The two shared bases and a story's private one, as they are handed to runs that may overlap.
    const given = ['binah_test', 'binah2_test', 'binah_s1007_test'];
    for (const name of given) expect(groupDatabaseUrl(at(name), 1)).toBe(at(name));
    const second = given.map((name) => groupDatabaseUrl(at(name), 2));
    expect(second).toEqual(['binah_g2_test', 'binah2_g2_test', 'binah_s1007_g2_test'].map(at));
  });

  it('E2E_GROUPS is a whole number from 1 to 4, 2 when unset, anything else refused', () => {
    expect([{}, { E2E_GROUPS: '' }].map((env) => e2eGroups(env))).toEqual([2, 2]);
    expect(['1', '2', '3', '4'].map((E2E_GROUPS) => e2eGroups({ E2E_GROUPS }))).toEqual([1, 2, 3, 4]);
    for (const E2E_GROUPS of ['0', '5', '-1', '2.5', '03', ' 3', 'three']) {
      expect(() => e2eGroups({ E2E_GROUPS })).toThrow('E2E_GROUPS must be a whole number from 1 to 4');
    }
  });
});
