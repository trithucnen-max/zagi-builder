export interface FilterableLocalLabel {
  id: number;
  name: string;
  page_ids?: string;
  sort_order?: number;
}

export interface MinimalAccount {
  zalo_id: string;
}

/**
 * Filters local labels for the Settings → Labels management screen:
 * - Global labels (empty `page_ids`) apply to all accounts and are ALWAYS visible.
 * - Orphan labels (attached only to removed/legacy accounts not in `accounts`) remain
 *   visible when viewing all accounts so the user can inspect, reassign, or delete them.
 */
export function filterLocalLabels<T extends FilterableLocalLabel>(
  localLabels: T[],
  filterAccounts: string[],
  accounts: MinimalAccount[],
  searchText: string,
): T[] {
  const q = searchText.trim().toLowerCase();
  const knownAccountIds = new Set(accounts.map((a) => a.zalo_id));
  const allAccountsSelected =
    filterAccounts.length === 0 ||
    (accounts.length > 0 && accounts.every((a) => filterAccounts.includes(a.zalo_id)));

  return localLabels
    .filter((l) => {
      if (filterAccounts.length > 0) {
        const pageIds = (l.page_ids || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (pageIds.length > 0) {
          const matchesFilter = filterAccounts.some((id) => pageIds.includes(id));
          const isOrphan = pageIds.every((pid) => !knownAccountIds.has(pid));
          if (!matchesFilter && !(allAccountsSelected && isOrphan)) return false;
        }
      }
      return !q || l.name.toLowerCase().includes(q);
    })
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name));
}
