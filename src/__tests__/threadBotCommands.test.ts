import { resolveThreadBotFromStorage, type PluginStorageRow } from '../services/plugins/threadBotCommands';
import { isAdminEmployeeRole } from '../services/employee/employeeTokenPolicy';

const PLUGIN_ID = 'io.github.trithucnen-max.aitrenmay';

const DYNAMIC_COMMANDS = [
  { command: 'hoi', argHint: '<câu hỏi>', description: 'Hỏi nhanh trợ lý {{name}}', needsArgs: true },
  { command: 'tomtat', argHint: '[2h | 40 | hôm nay]', description: 'Tóm tắt nhanh tin nhắn trôi', needsArgs: true },
  { command: 'nhac', argHint: '<giờ> <nội dung>', description: 'Đặt nhắc hẹn đồng bộ Nhắc hẹn Zalo & Lịch Zagi', needsArgs: true },
  { command: 'nho', argHint: '<kiến thức>', description: 'Dạy nhanh kiến thức mới cho trợ lý {{name}}', needsArgs: true },
  { command: 'sau', description: 'Đào sâu lại câu hỏi vừa hỏi bằng model mạnh', needsArgs: true },
  { command: 'task', description: 'Tạo công việc ERP từ câu trả lời gần nhất', needsArgs: true },
  { command: 'trangthai', description: 'Kiểm tra trạng thái & lượt dùng hôm nay của trợ lý', needsArgs: true },
  { command: 'duan', description: 'Xem tên trợ lý / dự án đang gắn vào hội thoại', needsArgs: true },
  { command: 'xong', description: 'Đóng phiên AI hiện tại, tin sau mở phiên mới', needsArgs: true },
];

const SAMPLE_ROWS: PluginStorageRow[] = [
  {
    plugin_id: PLUGIN_ID,
    key: 'botCommands',
    value_json: JSON.stringify(DYNAMIC_COMMANDS),
  },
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

describe('resolveThreadBotFromStorage (100% dynamic plugin_storage + manifest lookup)', () => {
  test('loads all dynamic commands from plugin_storage[botCommands] and interpolates {{name}}', () => {
    const res = resolveThreadBotFromStorage(SAMPLE_ROWS, {
      accountId: '266746582522774820',
      threadId: '5859577659075786182',
      enabledPluginIds: new Set([PLUGIN_ID]),
    });
    expect(res.attached).toBe(true);
    expect(res.assistantName).toBe('Anti');
    expect(res.commands.map((c) => c.command)).toEqual([
      'hoi', 'tomtat', 'nhac', 'nho', 'sau', 'task', 'trangthai', 'duan', 'xong',
    ]);
    expect(res.commands[0].description).toBe('Hỏi nhanh trợ lý Anti');
    expect(res.commands[3].description).toBe('Dạy nhanh kiến thức mới cho trợ lý Anti');
    expect(res.commands.every((c) => c.needsArgs === true)).toBe(true);
  });

  test('falls back to manifest.contributes.botCommands when plugin_storage[botCommands] is not written yet, and supports arbitrary future commands', () => {
    const rowsWithoutStorageCmds = SAMPLE_ROWS.filter((r) => r.key !== 'botCommands');
    const manifestMap = new Map([
      [PLUGIN_ID, [
        ...DYNAMIC_COMMANDS,
        { command: 'baogia_moi', argHint: '<mã SP>', description: 'Báo giá nhanh từ {{name}}', needsArgs: true },
      ]],
    ]);
    const res = resolveThreadBotFromStorage(rowsWithoutStorageCmds, {
      accountId: '266746582522774820',
      threadId: '5859577659075786182',
      enabledPluginIds: new Set([PLUGIN_ID]),
      manifestCommandsByPlugin: manifestMap,
    });
    expect(res.attached).toBe(true);
    expect(res.commands.map((c) => c.command)).toContain('baogia_moi');
    expect(res.commands.find((c) => c.command === 'baogia_moi')?.description).toBe('Báo giá nhanh từ Anti');
  });

  test('prepends custom /mentionName command when configured (e.g. /bao_cao_tong_hop)', () => {
    const res = resolveThreadBotFromStorage(SAMPLE_ROWS, {
      accountId: '266746582522774820',
      threadId: '9999999999',
      enabledPluginIds: new Set([PLUGIN_ID]),
    });
    expect(res.attached).toBe(true);
    expect(res.assistantName).toBe('Bao_cao_tong_hop');
    expect(res.commands[0].command).toBe('bao_cao_tong_hop');
    expect(res.commands.map((c) => c.command)).toContain('tomtat');
    expect(res.commands.map((c) => c.command)).toContain('nhac');
    expect(res.commands.map((c) => c.command)).toContain('nho');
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
