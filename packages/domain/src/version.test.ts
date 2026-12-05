import { describe, expect, it } from "vitest";

import { DOMAIN_PACKAGE_NAME, DOMAIN_VERSION, domainVersion } from "./index.js";

const SEMVER = /^\d+\.\d+\.\d+$/u;

describe("domain の公開入口", () => {
  it("パッケージ名と版を入口から公開する", () => {
    expect(DOMAIN_PACKAGE_NAME).toBe("@morse/domain");
    expect(DOMAIN_VERSION).toMatch(SEMVER);
  });

  it("版情報は凍結されていて書き換えられない", () => {
    expect(Object.isFrozen(domainVersion)).toBe(true);
    expect(domainVersion).toEqual({
      name: "@morse/domain",
      version: DOMAIN_VERSION,
    });
  });
});
