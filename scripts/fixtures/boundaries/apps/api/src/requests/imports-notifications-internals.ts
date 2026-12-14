// Fixture for scripts/lint-deps.test.mjs: requests must use notifications/public only (story 11-01).
import type { Outbox } from '../notifications/outbox';

export const outbox: Outbox = { queued: 0 };
