import { sampleRate, tracesSampler } from './traces-sampler.js';

describe('tracesSampler', () => {
  const original = process.env.SENTRY_TRACES_SAMPLE_RATE;
  afterEach(() => {
    if (original === undefined) delete process.env.SENTRY_TRACES_SAMPLE_RATE;
    else process.env.SENTRY_TRACES_SAMPLE_RATE = original;
  });

  it('off by default: rate 0 without SENTRY_TRACES_SAMPLE_RATE', () => {
    delete process.env.SENTRY_TRACES_SAMPLE_RATE;
    expect(tracesSampler({ name: 'GET /v1/books' })).toBe(0);
  });

  it('the configured rate, bounded to [0, 1]; malformed is 0', () => {
    expect(sampleRate('0.2')).toBe(0.2);
    expect(sampleRate('5')).toBe(1);
    expect(sampleRate('-1')).toBe(0);
    expect(sampleRate('abc')).toBe(0);
    expect(sampleRate('')).toBe(0);
  });

  it('health checks are never traced, even at rate 1 or under a sampled parent', () => {
    process.env.SENTRY_TRACES_SAMPLE_RATE = '1';
    expect(tracesSampler({ name: 'GET /v1/health' })).toBe(0);
    expect(tracesSampler({ name: 'GET /v1/health', parentSampled: true })).toBe(0);
    expect(tracesSampler({ name: 'GET /v1/books' })).toBe(1);
  });

  it('an inbound sampled parent cannot force a trace while the rate is 0 (anyone can send the header)', () => {
    process.env.SENTRY_TRACES_SAMPLE_RATE = '0';
    expect(tracesSampler({ name: 'GET /v1/books', parentSampled: true })).toBe(0);
    expect(tracesSampler({ name: 'GET /v1/books', parentSampled: false })).toBe(0);
  });

  it('an unsampled parent stops the trace; a sampled one keeps the configured rate', () => {
    process.env.SENTRY_TRACES_SAMPLE_RATE = '0.25';
    expect(tracesSampler({ name: 'GET /v1/books', parentSampled: true })).toBe(0.25);
    expect(tracesSampler({ name: 'GET /v1/books', parentSampled: false })).toBe(0);
  });
});
