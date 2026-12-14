// Fixture for scripts/lint-deps.test.mjs: shelf reads stock through the catalog, never inventory (story 11-06).
import type { StockLevel } from '../inventory/stock-level';

export const stock: StockLevel = { available: 0 };
