// Build-time only (vite.config.ts): never imported by the page.

export interface SiteInfo {
  /** The published site's address, ending in "/". */
  site: string | null;
  /** The source repository's address. */
  repo: string | null;
}

/** Where the published site and its source live: EOATLAS_SITE_URL and EOATLAS_REPO_URL when set (a custom domain),
 * otherwise read from the GitHub repository the Pages workflow builds (GITHUB_REPOSITORY is set in every Actions
 * job); both null in a local build. */
export function siteInfo(env: Readonly<Record<string, string | undefined>>): SiteInfo {
  const slug = env.GITHUB_REPOSITORY?.match(/^([\w.-]+)\/([\w.-]+)$/);
  const [owner, name] = slug ? [slug[1].toLowerCase(), slug[2]] : [null, null];
  const pages = owner && name ? (name.toLowerCase() === `${owner}.github.io` ? `https://${owner}.github.io/` : `https://${owner}.github.io/${name}/`) : null;
  const server = https(env.GITHUB_SERVER_URL) ?? "https://github.com/";
  const repo = slug ? new URL(`${slug[1]}/${slug[2]}`, server).toString() : null;
  return { site: env.EOATLAS_SITE_URL ? https(env.EOATLAS_SITE_URL, true) : pages, repo: env.EOATLAS_REPO_URL ? https(env.EOATLAS_REPO_URL, true, false) : repo };
}

/** An https address, normalised (no doubled slashes; a site's path, ``folder``, ends in "/"); null when absent. A
 * value set by hand that is not https stops the build rather than reach a link on the page. */
function https(value: string | undefined, required = false, folder = true): string | null {
  if (!value) return null;
  let url: URL | null = null;
  try { url = new URL(value); } catch { url = null; }
  if (!url || url.protocol !== "https:" || url.username || url.password) {
    if (required) throw new Error(`${value} is not an https address`);
    return null;
  }
  const path = url.pathname.split("/").filter(Boolean).join("/");
  url.pathname = folder ? `/${path}/`.replace(/\/\/$/, "/") : `/${path}`;
  url.search = "";
  url.hash = "";
  return url.toString();
}
