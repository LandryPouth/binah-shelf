import { changedFields, pick, type StoreProfile } from './store-change.rules.js';
import { storeChangeMail } from './store-change-mail.js';

const LIVE: StoreProfile = {
  name: 'Page 237',
  tagline: 'Librairie de quartier.',
  about: null,
  city: 'YAOUNDE',
  district: 'Bastos',
  address: 'Rue 1.839',
  hours: null,
  specialities: ['LITTERATURE_AFRICAINE', 'JEUNESSE'],
  activityType: 'SHOP_WITH_PREMISES',
};

describe('a change request’s diff (story 03-07)', () => {
  it('holds only the fields that differ, in the storefront’s order', () => {
    expect(changedFields(LIVE, { hours: '9 h – 19 h', name: 'Page 238', city: 'YAOUNDE' })).toEqual({ name: 'Page 238', hours: '9 h – 19 h' });
    expect(Object.keys(changedFields(LIVE, { hours: 'x', name: 'y', about: 'z' }))).toEqual(['name', 'about', 'hours']);
  });

  it('never counts the order of the specialities, nor clearing what is already empty', () => {
    expect(changedFields(LIVE, { specialities: ['JEUNESSE', 'LITTERATURE_AFRICAINE'], about: null })).toEqual({});
    expect(changedFields(LIVE, { specialities: ['SCOLAIRE', 'JEUNESSE'] })).toEqual({ specialities: ['JEUNESSE', 'SCOLAIRE'] });
  });

  it('picks the live values of the changed fields: the journal’s before', () => {
    expect(pick(LIVE, { name: 'Page 238', hours: 'x' })).toEqual({ name: 'Page 237', hours: null });
  });
});

describe('the seller’s emails (story 03-07)', () => {
  const env = { FRONTEND_URL: 'https://shelf.example' } as NodeJS.ProcessEnv;
  it('lead to « Ma vitrine »; a refusal quotes its reason', () => {
    const approved = storeChangeMail('APPROVED', 'Page 238', null, env);
    expect(approved.link).toBe('https://shelf.example/seller');
    expect(approved.subject).toContain('Page 238');
    const refused = storeChangeMail('REFUSED', 'Page 237', 'Le nom ressemble à un autre.', env);
    expect(refused.line).toContain('« Le nom ressemble à un autre. »');
  });
});
