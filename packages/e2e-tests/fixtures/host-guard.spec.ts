import { describe, expect, it } from "vitest";
import { classifyDbUrlHost, isLocalDbHost } from "./host-guard";

describe("isLocalDbHost", () => {
  it.each(["localhost", "127.0.0.1", "::1", "[::1]", "postgres", "binah-postgres"])("accepts %s", (host) => {
    expect(isLocalDbHost(host)).toBe(true);
  });

  it.each(["db.example.com", "ep-cool-name.eu-central-1.aws.neon.tech", "10.0.0.5", "", null, undefined])(
    "refuses %s",
    (host) => {
      expect(isLocalDbHost(host)).toBe(false);
    },
  );
});

describe("classifyDbUrlHost", () => {
  it("names a local host", () => {
    expect(classifyDbUrlHost("postgresql://u:p@localhost:5433/binah_e2e")).toEqual({ local: true, hostname: "localhost" });
  });

  it("names a remote host as not local", () => {
    expect(classifyDbUrlHost("postgresql://u:p@db.example.com:5432/binah_e2e")).toEqual({
      local: false,
      hostname: "db.example.com",
    });
  });

  it("refuses a missing URL with a reason", () => {
    const result = classifyDbUrlHost(undefined);
    expect(result.local).toBe(false);
    expect(result.error).toMatch(/DATABASE_URL/);
  });

  it("refuses an unreadable URL without printing it", () => {
    const result = classifyDbUrlHost("not a url with secret-password");
    expect(result.local).toBe(false);
    expect(result.error).toBeDefined();
    expect(result.error).not.toContain("secret-password");
  });

  it("refuses a host smuggled through ?host=", () => {
    const result = classifyDbUrlHost("postgresql://u:p@localhost:5433/binah_e2e?host=db.example.com");
    expect(result.local).toBe(false);
    expect(result.error).toMatch(/host/);
  });
});
