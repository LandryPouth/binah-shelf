import { describe, expect, it } from "vitest";
import { databaseIdentity, databaseRefusal, isRemoteMode, journeyDatabaseUrl, readsSameDatabase, remoteTarget } from "./remote-mode";

const HOST = "ep-preview-1.eu-central-1.aws.neon.tech";
const POOLED = "ep-preview-1-pooler.eu-central-1.aws.neon.tech";
const PROD = "ep-prod-9.eu-central-1.aws.neon.tech";
const PROD_POOLED = "ep-prod-9-pooler.eu-central-1.aws.neon.tech";
const url = (host: string, query = "") => `postgresql://owner:s3cret@${host}/binah${query}`;

const env = (over: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
  E2E_REMOTE: "1",
  E2E_WEB_URL: "https://preview.example.com",
  E2E_API_URL: "https://api.example.com/",
  E2E_DB_HOSTS: HOST,
  PRODUCTION_DB_HOST: PROD,
  DATABASE_URL: url(HOST),
  ...over,
});

describe("isRemoteMode", () => {
  it("is on with E2E_REMOTE=1 only", () => {
    expect(isRemoteMode({ E2E_REMOTE: "1" })).toBe(true);
    for (const value of [undefined, "", "0", "true", "yes"]) expect(isRemoteMode({ E2E_REMOTE: value })).toBe(false);
  });
});

describe("remoteTarget", () => {
  it("accepts an allow-listed database that is not production", () => {
    expect(remoteTarget(env())).toEqual({
      web: "https://preview.example.com",
      api: "https://api.example.com",
      databaseUrl: url(HOST),
      productionHost: PROD,
    });
  });

  it("takes the pooled and the direct spelling of a host as one database", () => {
    expect(remoteTarget(env({ DATABASE_URL: url(POOLED) })).databaseUrl).toBe(url(POOLED));
    expect(remoteTarget(env({ E2E_DB_HOSTS: `ep-other.example.com, ${POOLED}` })).databaseUrl).toBe(url(HOST));
  });

  it("takes a Neon host with or without its cell label as one endpoint, pooled or not", () => {
    const celled = "ep-preview-1.c-2.eu-central-1.aws.neon.tech";
    const celledPooled = "ep-preview-1-pooler.c-2.eu-central-1.aws.neon.tech";
    for (const host of [celled, celledPooled]) expect(remoteTarget(env({ DATABASE_URL: url(host) })).databaseUrl).toBe(url(host));
    for (const production of [PROD, PROD_POOLED]) {
      for (const host of ["ep-prod-9.c-2.eu-central-1.aws.neon.tech", "ep-prod-9-pooler.c-2.eu-central-1.aws.neon.tech"]) {
        expect(() => remoteTarget(env({ DATABASE_URL: url(host), E2E_DB_HOSTS: `${HOST},${host}`, PRODUCTION_DB_HOST: production }))).toThrow(/production/);
      }
    }
  });

  it("keeps the full host outside Neon", () => {
    expect(() => remoteTarget(env({ DATABASE_URL: url("db.other.example.com"), E2E_DB_HOSTS: "db.example.com" }))).toThrow(/E2E_DB_HOSTS/);
  });

  it("refuses a connection string with « options »: Neon routes by it to another endpoint", () => {
    for (const query of ["?options=endpoint%3Dep-prod-9", "?sslmode=require&OPTIONS=x"]) {
      expect(() => remoteTarget(env({ DATABASE_URL: url(HOST, query) }))).toThrow(/options/);
    }
  });

  it.each(["E2E_WEB_URL", "E2E_API_URL"])("refuses the production API's address in %s", (name) => {
    for (const value of ["https://binah-api.onrender.com", "https://BINAH-API.onrender.com./"]) {
      expect(() => remoteTarget(env({ [name]: value }))).toThrow(/adresse de production/);
    }
  });

  it.each([
    ["E2E_WEB_URL", "PRODUCTION_WEB_URL"],
    ["E2E_API_URL", "PRODUCTION_API_URL"],
  ])("refuses %s when %s names it, and an unreadable name", (name, production) => {
    for (const value of ["https://shop.example.cm", "https://shop.example.cm/"]) {
      expect(() => remoteTarget(env({ [name]: "https://shop.example.cm", [production]: value }))).toThrow(/adresse de production/);
    }
    expect(() => remoteTarget(env({ [production]: "nonsense" }))).toThrow(new RegExp(production));
    expect(remoteTarget(env({ [production]: "https://shop.example.cm" })).web).toBe("https://preview.example.com");
  });

  it("refuses the switch itself when it is off", () => {
    expect(() => remoteTarget(env({ E2E_REMOTE: undefined }))).toThrow(/E2E_REMOTE/);
  });

  it.each([
    ["direct", PROD, PROD],
    ["pooled", PROD_POOLED, PROD],
    ["direct, production written pooled", PROD, PROD_POOLED],
    ["pooled, production written as a connection string", PROD_POOLED, url(PROD)],
  ])("refuses the production database (%s), even allow-listed", (_name, host, production) => {
    const run = () => remoteTarget(env({ DATABASE_URL: url(host), E2E_DB_HOSTS: `${HOST},${host}`, PRODUCTION_DB_HOST: production }));
    expect(run).toThrow(/production/);
  });

  it("refuses while PRODUCTION_DB_HOST is unset or unreadable", () => {
    expect(() => remoteTarget(env({ PRODUCTION_DB_HOST: undefined }))).toThrow(/PRODUCTION_DB_HOST/);
    expect(() => remoteTarget(env({ PRODUCTION_DB_HOST: "not a host" }))).toThrow(/PRODUCTION_DB_HOST/);
  });

  it("refuses a host that is not in the allow-list, and an empty or unreadable list", () => {
    expect(() => remoteTarget(env({ DATABASE_URL: url("ep-else-2.eu-central-1.aws.neon.tech") }))).toThrow(/E2E_DB_HOSTS/);
    expect(() => remoteTarget(env({ E2E_DB_HOSTS: undefined }))).toThrow(/E2E_DB_HOSTS/);
    expect(() => remoteTarget(env({ E2E_DB_HOSTS: " , " }))).toThrow(/E2E_DB_HOSTS/);
    expect(() => remoteTarget(env({ E2E_DB_HOSTS: `${HOST},not a host` }))).toThrow(/E2E_DB_HOSTS/);
  });

  it("refuses a missing, unreadable or non-PostgreSQL DATABASE_URL, and a host smuggled through ?host=", () => {
    expect(() => remoteTarget(env({ DATABASE_URL: undefined }))).toThrow(/DATABASE_URL/);
    expect(() => remoteTarget(env({ DATABASE_URL: "garbage" }))).toThrow(/DATABASE_URL/);
    expect(() => remoteTarget(env({ DATABASE_URL: `https://${HOST}/binah` }))).toThrow(/DATABASE_URL/);
    expect(() => remoteTarget(env({ DATABASE_URL: url(HOST, `?host=${PROD}`) }))).toThrow(/DATABASE_URL/);
  });

  it.each(["E2E_WEB_URL", "E2E_API_URL"])("refuses %s missing, not https, or more than an origin", (name) => {
    for (const value of [undefined, "http://preview.example.com", "https://user:pw@preview.example.com", "https://preview.example.com/fr", "nonsense"]) {
      expect(() => remoteTarget(env({ [name]: value }))).toThrow(new RegExp(name));
    }
  });

  it("refuses the CSP run: it reads a local build", () => {
    expect(() => remoteTarget(env({ E2E_WEB: "production" }))).toThrow(/E2E_WEB/);
  });

  it("never prints a password or a URL in a refusal", () => {
    for (const over of [{ DATABASE_URL: url(PROD) }, { E2E_DB_HOSTS: "x.example.com" }, { DATABASE_URL: url(HOST, "?host=x") }]) {
      let message = "";
      try {
        remoteTarget(env(over));
      } catch (error) {
        message = String(error);
      }
      expect(message).not.toBe("");
      expect(message).not.toContain("s3cret");
      expect(message).not.toContain("postgresql://");
    }
  });
});

describe("journeyDatabaseUrl and databaseRefusal", () => {
  it("without the mode, a hosted database is refused whatever else is set", () => {
    const local = env({ E2E_REMOTE: undefined });
    expect(() => journeyDatabaseUrl(local)).toThrow(/hôte non local/);
    expect(databaseRefusal(url(HOST), local)).toMatch(/hôte non local/);
  });

  it("without the mode, the local dev URL still becomes binah_e2e", () => {
    expect(journeyDatabaseUrl({ DATABASE_URL: "postgresql://u:p@localhost:5433/binah" })).toBe("postgresql://u:p@localhost:5433/binah_e2e");
  });

  it("in remote mode, only the target's own URL", () => {
    expect(journeyDatabaseUrl(env())).toBe(url(HOST));
    expect(databaseRefusal(url(HOST), env())).toBeNull();
    expect(databaseRefusal(url(PROD), env())).toMatch(/Suite E2E refusée/);
    expect(databaseRefusal("postgresql://u:p@localhost:5433/binah_e2e", env())).toMatch(/Suite E2E refusée/);
  });

  it("in remote mode, refuses through the guard before giving any URL", () => {
    expect(() => journeyDatabaseUrl(env({ PRODUCTION_DB_HOST: undefined }))).toThrow(/PRODUCTION_DB_HOST/);
    expect(() => databaseRefusal(url(HOST), env({ E2E_DB_HOSTS: "x.example.com" }))).toThrow(/E2E_DB_HOSTS/);
  });
});

describe("databaseIdentity", () => {
  it("is one for the spellings of a Neon endpoint, and tells databases apart", () => {
    expect(databaseIdentity(url(HOST))).toBe(databaseIdentity(url("ep-preview-1-pooler.c-2.eu-central-1.aws.neon.tech", "?sslmode=require")));
    expect(databaseIdentity(url(HOST))).not.toBe(databaseIdentity(url(PROD)));
    expect(databaseIdentity(url(HOST))).not.toBe(databaseIdentity(url(HOST).replace("/binah", "/other")));
    expect(databaseIdentity(url(HOST))).not.toContain("s3cret");
  });
});

describe("readsSameDatabase", () => {
  it("is true when every copy the API names is in the database", () => {
    expect(readsSameDatabase(["a"], ["a", "b"])).toBe(true);
  });

  it("is false for another database's ids, or when the API names none", () => {
    expect(readsSameDatabase(["z"], ["a"])).toBe(false);
    expect(readsSameDatabase(["a", "z"], ["a"])).toBe(false);
    expect(readsSameDatabase([], ["a"])).toBe(false);
  });
});
