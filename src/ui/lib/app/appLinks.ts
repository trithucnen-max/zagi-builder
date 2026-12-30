/**
 * Public Zagi links kept in one place.
 */

/** GitHub repository (owner/name). */
export const GITHUB_REPO = 'trithucnen-max/zagi-builder';
/** Source / releases on GitHub. */
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO}`;
/** Issues URL (kept for compatibility, not linked in UI). */
export const GITHUB_ISSUES_URL = `${GITHUB_REPO_URL}/issues`;
export const GITHUB_NEW_ISSUE_URL = `${GITHUB_ISSUES_URL}/new`;
/** Every version: installers and notes. */
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
/** Release list of the GitHub API. */
export const GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${GITHUB_REPO}/releases`;

/** Basancorp / Zagi support & website. */
export const SUPPORT_TELEGRAM_URL = 'https://basancorp.com';
export const COMMUNITY_TELEGRAM_URL = 'https://basancorp.com';
export const USER_GUIDE_URL = 'https://zagi.vn';
export const TERMS_URL = 'https://zagi.vn';

/** One GitHub issue (a known problem a guide points to). */
export function githubIssueUrl(issue: number): string {
  return `${GITHUB_ISSUES_URL}/${issue}`;
}

/** Release page of one version ("26.12.2" → …/releases/tag/v26.12.2). */
export function githubReleaseTagUrl(version: string): string {
  return `${GITHUB_RELEASES_URL}/tag/v${version}`;
}

/** Direct download of one file of the latest release (macOS installers). */
export function githubLatestDownloadUrl(fileName: string): string {
  return `${GITHUB_RELEASES_URL}/latest/download/${fileName}`;
}

/** A link as written for people: no https:// or www., no trailing slash ("t.me/ZagiCommunity"). */
export function linkLabel(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
}
