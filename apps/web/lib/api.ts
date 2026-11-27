import { createApiClient } from "@binah/openapi-client";

/** Server-side client of the Binah Shelf API (`API_URL`, the NestJS app on port 8000 in dev). */
export const api = createApiClient(process.env.API_URL ?? "http://localhost:8000");
