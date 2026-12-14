import { PREFERENCE_KIND_OF } from './notifications.service.js';

/** Story 11-04 spec: a found request obeys « Réponses à mes demandes » (REQUEST_ANSWERED's preference). */
describe('PREFERENCE_KIND_OF', () => {
  it('a found request follows the answers preference; an answer its own', () => {
    expect(PREFERENCE_KIND_OF.REQUEST_FOUND).toBe('REQUEST_ANSWERED');
    expect(PREFERENCE_KIND_OF.REQUEST_ANSWERED).toBe('REQUEST_ANSWERED');
  });
});
