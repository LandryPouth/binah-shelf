import { optOutWord, previousNotificationStatuses } from './delivery-statuses.js';

describe('notification statuses only move forward (story 11-02)', () => {
  it('delivered from sent, read from sent or delivered, failed from sent only', () => {
    expect(previousNotificationStatuses('DELIVERED')).toEqual(['SENT']);
    expect(previousNotificationStatuses('READ')).toEqual(['SENT', 'DELIVERED']);
    expect(previousNotificationStatuses('FAILED')).toEqual(['SENT']);
  });

  it('never back: read never returns to delivered, nothing returns to sent', () => {
    expect(previousNotificationStatuses('DELIVERED')).not.toContain('READ');
    expect(previousNotificationStatuses('FAILED')).not.toContain('DELIVERED');
    expect(previousNotificationStatuses('SENT')).toEqual([]);
  });
});

describe('the opt-out words', () => {
  it.each([
    ['STOP', 'STOP'],
    [' stop ', 'STOP'],
    ['Stop', 'STOP'],
    ['ARRÊT', 'STOP'],
    ['arret', 'STOP'],
    ['Arrêt\n', 'STOP'],
    ['START', 'START'],
    ['start', 'START'],
  ])('%j → %s', (text, word) => {
    expect(optOutWord(text)).toBe(word);
  });

  it.each(['Bonjour', 'STOP please', 'STOPP', 'ARRÊTEZ', '', 'S T O P'])('%j is no opt-out word', (text) => {
    expect(optOutWord(text)).toBeNull();
  });
});
