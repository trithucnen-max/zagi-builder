import {
  botCommandKeyAction,
  matchQuickMessageTrigger,
  matchSlashTrigger,
  suggestBotCommands,
  typedBotCommand,
  type SlashCommandItem,
} from '../ui/lib/chat/telegram/botCommandSuggest';

const DYNAMIC_PLUGIN_COMMANDS: SlashCommandItem[] = [
  { command: 'hoi', argHint: '<câu hỏi>', description: 'Hỏi nhanh trợ lý Anti', needsArgs: true },
  { command: 'tomtat', argHint: '[2h | 40 | hôm nay]', description: 'Tóm tắt nhanh tin nhắn trôi', needsArgs: true },
  { command: 'nhac', argHint: '<giờ> <nội dung>', description: 'Đặt nhắc hẹn đồng bộ Zalo', needsArgs: true },
  { command: 'nho', argHint: '<kiến thức>', description: 'Dạy nhanh kiến thức mới', needsArgs: true },
  { command: 'sau', description: 'Đào sâu lại câu hỏi', needsArgs: true },
  { command: 'task', description: 'Tạo công việc ERP', needsArgs: true },
  { command: 'trangthai', description: 'Kiểm tra trạng thái', needsArgs: true },
  { command: 'duan', description: 'Xem tên trợ lý', needsArgs: true },
  { command: 'xong', description: 'Đóng phiên AI hiện tại', needsArgs: true },
];

describe('Slash bot commands (/) and Quick message trigger (\\)', () => {
  test('matchSlashTrigger only triggers when / is at index 0 with no spaces', () => {
    expect(matchSlashTrigger('/')).toBe('');
    expect(matchSlashTrigger('/hoi')).toBe('hoi');
    expect(matchSlashTrigger('/nhac')).toBe('nhac');
    expect(matchSlashTrigger('/hoi câu hỏi')).toBeNull();
    expect(matchSlashTrigger('28/12/2026')).toBeNull();
    expect(matchSlashTrigger('https://zagi.vn')).toBeNull();
    expect(matchSlashTrigger('xin chào /hoi')).toBeNull();
    expect(matchSlashTrigger('\\chao')).toBeNull();
  });

  test('matchQuickMessageTrigger only triggers when \\ is at index 0 with no spaces', () => {
    expect(matchQuickMessageTrigger('\\')).toBe('');
    expect(matchQuickMessageTrigger('\\chao')).toBe('chao');
    expect(matchQuickMessageTrigger('\\chao ban')).toBeNull();
    expect(matchQuickMessageTrigger('C:\\Users\\Admin')).toBeNull();
    expect(matchQuickMessageTrigger('/hoi')).toBeNull();
  });

  test('suggestBotCommands filters any dynamic plugin commands by prefix', () => {
    expect(suggestBotCommands(DYNAMIC_PLUGIN_COMMANDS, '/')).toHaveLength(9);
    expect(suggestBotCommands(DYNAMIC_PLUGIN_COMMANDS, '/n').map((c) => c.command)).toEqual(['nhac', 'nho']);
    expect(suggestBotCommands(DYNAMIC_PLUGIN_COMMANDS, '/t').map((c) => c.command)).toEqual(['tomtat', 'task', 'trangthai']);
    expect(suggestBotCommands(DYNAMIC_PLUGIN_COMMANDS, '/to').map((c) => c.command)).toEqual(['tomtat']);
    expect(suggestBotCommands(DYNAMIC_PLUGIN_COMMANDS, '/xyz')).toEqual([]);
    expect(suggestBotCommands(DYNAMIC_PLUGIN_COMMANDS, '/hoi nội dung')).toEqual([]);
  });

  test('botCommandKeyAction fills commands with needsArgs=true on Enter and sends parameterless commands on Enter', () => {
    const hoi = DYNAMIC_PLUGIN_COMMANDS.find((c) => c.command === 'hoi')!;
    const nhac = DYNAMIC_PLUGIN_COMMANDS.find((c) => c.command === 'nhac')!;

    expect(botCommandKeyAction('Enter', hoi, { text: '/h' })).toBe('fill');
    expect(botCommandKeyAction('Enter', hoi, { text: '/hoi' })).toBe('fill');
    expect(botCommandKeyAction('Tab', hoi, { text: '/h' })).toBe('fill');

    expect(botCommandKeyAction('Enter', nhac, { text: '/nh' })).toBe('fill');
    expect(botCommandKeyAction('Tab', nhac, { text: '/nh' })).toBe('fill');

    // Backward-compatible string argument (Telegram bot commands)
    expect(botCommandKeyAction('Enter', 'start', { text: '/st' })).toBe('send');
    expect(botCommandKeyAction('Tab', 'start', { text: '/st' })).toBe('fill');
    expect(typedBotCommand('/Nhac')).toBe('nhac');
  });
});
