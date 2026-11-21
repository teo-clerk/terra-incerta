import { describe, expect, it } from "vitest";
import { siteInfo } from "./siteInfo";

describe("where the published site and its source live", () => {
  it("reads a project site's address and repository from the Pages workflow's GitHub repository", () => {
    expect(siteInfo({ GITHUB_REPOSITORY: "Some-One/terra-incerta", GITHUB_SERVER_URL: "https://github.com" }))
      .toEqual({ site: "https://some-one.github.io/terra-incerta/", repo: "https://github.com/Some-One/terra-incerta" });
  });

  it("puts a user site at the root", () => {
    expect(siteInfo({ GITHUB_REPOSITORY: "someone/Someone.github.io" }).site).toBe("https://someone.github.io/");
  });

  it("takes an address set by hand over the repository's, and knows neither in a local build", () => {
    expect(siteInfo({ GITHUB_REPOSITORY: "a/b", EOATLAS_SITE_URL: "https://terra.example.org", EOATLAS_REPO_URL: "https://git.example.org/b" }))
      .toEqual({ site: "https://terra.example.org/", repo: "https://git.example.org/b" });
    expect(siteInfo({})).toEqual({ site: null, repo: null });
    expect(siteInfo({ GITHUB_REPOSITORY: "not a slug" })).toEqual({ site: null, repo: null });
  });

  it("stops the build on an address set by hand that is not https, and tidies a doubled slash", () => {
    expect(() => siteInfo({ EOATLAS_REPO_URL: "javascript:alert(1)" })).toThrow(/not an https address/);
    expect(() => siteInfo({ EOATLAS_SITE_URL: "http://terra.example.org" })).toThrow(/not an https address/);
    expect(siteInfo({ EOATLAS_SITE_URL: "https://x.example//evil.com/" }).site).toBe("https://x.example/evil.com/");
  });
});
