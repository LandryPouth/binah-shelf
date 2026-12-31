import { groupDatabaseUrl } from './test-database-url.js';

const at = (name: string) => `postgresql://u:p@localhost:5433/${name}?schema=public`;

describe('the suite’s databases, one per parallel group', () => {
  it('group 1 keeps the database given, group 2 has its own, still ending in _test, never another run’s', () => {
    // The two shared bases and a story's private one, as they are handed to runs that may overlap.
    const given = ['binah_test', 'binah2_test', 'binah_s1007_test'];
    for (const name of given) expect(groupDatabaseUrl(at(name), 1)).toBe(at(name));
    const second = given.map((name) => groupDatabaseUrl(at(name), 2));
    expect(second).toEqual(['binah_g2_test', 'binah2_g2_test', 'binah_s1007_g2_test'].map(at));
  });
});
