import { resolveThreadBotFromStorage, type PluginStorageRow } from '../services/plugins/threadBotCommands';
import { isAdminEmployeeRole } from '../services/employee/employeeTokenPolicy';

const PLUGIN_ID = 'io.github.trithucnen-max.aitrenmay';

const SAMPLE_ROWS: PluginStorageRow[] = [
  {
    plugin_id: PLUGIN_ID,
    key: 'assistants',
    value_json: JSON.stringify([
      { id: 'anti', name: 'Anti', paused: false },
      { id: 'baocao', name: 'Bao_cao_tong_hop', paused: false },
      { id: 'paused-bot', name: 'PausedBot', paused: true },
    ]),
  },
  {
    plugin_id: PLUGIN_ID,
    key: 'groups',
    value_json: JSON.stringify([
      {
        id: 'g_24683ef64cbc',
        channel: 'zalo',
        accountId: '266746582522774820',
        threadId: '5859577659075786182',
        topicId: '',
        name: 'Vợ yêu Lê Thị Thu Hiền',
        assistantId: 'anti',
        mentionName: '@anti',
        botName: '',
        paused: false,
      },
      {
        id: 'g_office',
        channel: 'zalo',
        accountId: '266746582522774820',
        threadId: '9999999999',
        topicId: '',
        name: '[Office] Basan Corp',
        assistantId: 'baocao',
        mentionName: '/bao_cao_tong_hop',
        botName: 'Bao_cao_tong_hop',
        paused: false,
      },
      {
        id: 'g_paused',
        channel: 'zalo',
        accountId: '266746582522774820',
        threadId: '1111111111',
        topicId: '',
        assistantId: 'anti',
        paused: true,
      },
    ]),
  },
];

describe('resolveThreadBotFromStorage (SQLite plugin_storage lookup)', () => {
  test('matches attached assistant Anti on Vợ yêu Lê Thị Thu Hiền', () => {
    const res = resolveThreadBotFromStorage(SAMPLE_ROWS, {
      accountId: '266746582522774820',
      threadId: '5859577659075786182',
      enabledPluginIds: new Set([PLUGIN_ID]),
    });
    expect(res.attached).toBe(true);
    expect(res.assistantName).toBe('Anti');
    expect(res.commands.map((c) => c.command)).toEqual(['hoi', 'sau', 'task', 'trangthai', 'duan', 'xong']);
    expect(res.commands[0].needsArgs).toBe(true);
    expect(res.commands[1].needsArgs).toBe(false);
  });

  test('prepends custom /mentionName command when configured (e.g. /bao_cao_tong_hop)', () => {
    const res = resolveThreadBotFromStorage(SAMPLE_ROWS, {
      accountId: '266746582522774820',
      threadId: '9999999999',
      enabledPluginIds: new Set([PLUGIN_ID]),
    });
    expect(res.attached).toBe(true);
    expect(res.assistantName).toBe('Bao_cao_tong_hop');
    expect(res.commands.map((c) => c.command)).toEqual([
      'bao_cao_tong_hop', 'hoi', 'sau', 'task', 'trangthai', 'duan', 'xong',
    ]);
    expect(res.commands[0].needsArgs).toBe(true);
  });

  test('returns attached=false for unbound conversations, paused bindings, or disabled plugins', () => {
    const unbound = resolveThreadBotFromStorage(SAMPLE_ROWS, {
      accountId: '266746582522774820',
      threadId: '7777777777',
      enabledPluginIds: new Set([PLUGIN_ID]),
    });
    expect(unbound).toEqual({ attached: false, assistantName: '', commands: [] });

    const paused = resolveThreadBotFromStorage(SAMPLE_ROWS, {
      accountId: '266746582522774820',
      threadId: '1111111111',
      enabledPluginIds: new Set([PLUGIN_ID]),
    });
    expect(paused.attached).toBe(false);

    const disabled = resolveThreadBotFromStorage(SAMPLE_ROWS, {
      accountId: '266746582522774820',
      threadId: '5859577659075786182',
      enabledPluginIds: new Set(),
    });
    expect(disabled.attached).toBe(false);
  });
});

describe('isAdminEmployeeRole', () => {
  test('recognizes admin and boss roles case-insensitively', () => {
    expect(isAdminEmployeeRole('admin')).toBe(true);
    expect(isAdminEmployeeRole('ADMIN')).toBe(true);
    expect(isAdminEmployeeRole('boss')).toBe(true);
    expect(isAdminEmployeeRole('employee')).toBe(false);
    expect(isAdminEmployeeRole('')).toBe(false);
    expect(isAdminEmployeeRole(null)).toBe(false);
  });
});
