// Fixture for scripts/lint-deps.test.mjs: another module must not import the internals of shelf (story 11-06).
import type { ShelfSummary } from '../shelf/shelf-summary';

export const summary: ShelfSummary = { count: 0 };
