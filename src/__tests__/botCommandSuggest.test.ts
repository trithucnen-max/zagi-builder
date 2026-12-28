import {
  botCommandKeyAction,
  getDefaultZagiBotCommands,
  matchQuickMessageTrigger,
  matchSlashTrigger,
  suggestBotCommands,
  typedBotCommand,
} from '../ui/lib/chat/telegram/botCommandSuggest';

describe('Slash bot commands (/) and Quick message trigger (\\)', () => {
  test('getDefaultZagiBotCommands returns the 6 Zagi Connect AI commands with needsArgs=true (fill into composer, never auto-send)', () => {
    const cmds = getDefaultZagiBotCommands();
    expect(cmds.map((c) => c.command)).toEqual(['hoi', 'sau', 'task', 'trangthai', 'duan', 'xong']);
    expect(cmds.every((c) => c.needsArgs === true)).toBe(true);
  });

  test('matchSlashTrigger only triggers when / is at index 0 with no spaces', () => {
    expect(matchSlashTrigger('/')).toBe('');
    expect(matchSlashTrigger('/hoi')).toBe('hoi');
    expect(matchSlashTrigger('/t')).toBe('t');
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

  test('suggestBotCommands filters default Zagi commands by prefix', () => {
    const cmds = getDefaultZagiBotCommands();
    expect(suggestBotCommands(cmds, '/')).toHaveLength(6);
    expect(suggestBotCommands(cmds, '/h').map((c) => c.command)).toEqual(['hoi']);
    expect(suggestBotCommands(cmds, '/t').map((c) => c.command)).toEqual(['task', 'trangthai']);
    expect(suggestBotCommands(cmds, '/tr').map((c) => c.command)).toEqual(['trangthai']);
    expect(suggestBotCommands(cmds, '/xyz')).toEqual([]);
    expect(suggestBotCommands(cmds, '/hoi nội dung')).toEqual([]);
  });

  test('botCommandKeyAction fills commands with needsArgs=true on Enter and sends parameterless commands on Enter', () => {
    const cmds = getDefaultZagiBotCommands();
    const hoi = cmds.find((c) => c.command === 'hoi')!;
    const trangthai = cmds.find((c) => c.command === 'trangthai')!;

    // /hoi needsArgs -> Enter fills "/hoi " instead of sending empty "/hoi"
    expect(botCommandKeyAction('Enter', hoi, { text: '/h' })).toBe('fill');
    expect(botCommandKeyAction('Enter', hoi, { text: '/hoi' })).toBe('fill');
    expect(botCommandKeyAction('Tab', hoi, { text: '/h' })).toBe('fill');

    // /trangthai also fills into composer (needsArgs=true) so user can review/edit before pressing Enter
    expect(botCommandKeyAction('Enter', trangthai, { text: '/tr' })).toBe('fill');
    expect(botCommandKeyAction('Tab', trangthai, { text: '/tr' })).toBe('fill');
    expect(botCommandKeyAction('Enter', trangthai, { text: '/trangthai' })).toBe('fill');

    // Backward-compatible string argument (Telegram bot commands)
    expect(botCommandKeyAction('Enter', 'start', { text: '/st' })).toBe('send');
    expect(botCommandKeyAction('Tab', 'start', { text: '/st' })).toBe('fill');
    expect(typedBotCommand('/Hoi')).toBe('hoi');
  });
});
