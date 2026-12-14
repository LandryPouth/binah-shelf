// Fixture for scripts/lint-deps.test.mjs: another module must not import the internals of requests (story 11-01).
import type { RequestReport } from '../requests/request-report';

export const report: RequestReport = { open: 0 };
