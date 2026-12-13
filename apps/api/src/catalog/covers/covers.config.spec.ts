import { createCoverSource } from './covers.config.js';

describe('createCoverSource', () => {
  it('is configured with a contact, not without', () => {
    expect(createCoverSource({ OPEN_LIBRARY_CONTACT: 'landryp.dev@gmail.com', NODE_ENV: 'test' }).configured).toBe(true);
    expect(createCoverSource({ NODE_ENV: 'test' }).configured).toBe(false);
    expect(createCoverSource({ OPEN_LIBRARY_CONTACT: '  ', NODE_ENV: 'production' }).configured).toBe(false);
  });

  it('refuses a malformed contact, naming the variable and not the value', () => {
    for (const value of ['not-an-address', 'a b@example.test', 'x@example.test) evil (']) {
      expect(() => createCoverSource({ OPEN_LIBRARY_CONTACT: value })).toThrow(/^OPEN_LIBRARY_CONTACT must be an email address/);
      expect(() => createCoverSource({ OPEN_LIBRARY_CONTACT: value })).not.toThrow(value);
    }
  });

  it('sends nothing in tests, even configured', async () => {
    await expect(createCoverSource({ OPEN_LIBRARY_CONTACT: 'landryp.dev@gmail.com', NODE_ENV: 'test' }).find('9782266261548')).rejects.toThrow('Cover source unavailable');
  });
});
