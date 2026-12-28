import { filterLocalLabels } from '../shared/labels/filterLocalLabels';

describe('filterLocalLabels (Settings → Nhãn → Local)', () => {
  const accounts = [{ zalo_id: 'acc1' }];
  const twoAccounts = [{ zalo_id: 'acc1' }, { zalo_id: 'acc2' }];
  const labels = [
    { id: 1, name: 'Khách hàng', page_ids: 'acc1', sort_order: 0 },
    { id: 2, name: 'Lô 1', page_ids: '', sort_order: 0 },
    { id: 3, name: 'Admin Solar', page_ids: '', sort_order: 0 },
    { id: 4, name: 'Nhãn acc2', page_ids: 'acc2', sort_order: 0 },
    { id: 5, name: 'Nhãn nick cũ', page_ids: 'removed_acc_999', sort_order: 0 },
  ];

  test('single-account auto-select still shows global labels (page_ids="") and orphan labels', () => {
    const result = filterLocalLabels(labels, ['acc1'], accounts, '');
    expect(result.map((l) => l.id)).toEqual([3, 1, 2, 4, 5]);
  });

  test('filtering to one of multiple accounts shows that account + global labels, hiding other accounts and orphans', () => {
    const result = filterLocalLabels(labels, ['acc1'], twoAccounts, '');
    expect(result.map((l) => l.id)).toEqual([3, 1, 2]);
  });

  test('selecting all accounts in multi-account setup includes orphan labels for cleanup', () => {
    const result = filterLocalLabels(labels, ['acc1', 'acc2'], twoAccounts, '');
    expect(result.map((l) => l.id)).toEqual([3, 1, 2, 4, 5]);
  });

  test('search query filters case-insensitively', () => {
    const result = filterLocalLabels(labels, ['acc1'], accounts, 'lô 1');
    expect(result.map((l) => l.name)).toEqual(['Lô 1']);
  });
});
