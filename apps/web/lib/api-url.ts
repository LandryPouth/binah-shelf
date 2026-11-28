/** Where the NestJS API listens (`API_URL`; port 8000 in development). */
export const apiUrl = () => (process.env.API_URL ?? "http://localhost:8000").replace(/\/+$/, "");
