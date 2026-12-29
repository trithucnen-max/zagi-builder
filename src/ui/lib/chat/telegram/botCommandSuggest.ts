/**
 * "/" slash command suggestions in the composer (Telegram-style):
 * - In a Telegram Bot 1-1 chat: offers that bot's dynamic commands from Telegram.
 * - In conversations with an attached AI plugin assistant (e.g. Zagi Connect AI):
 *   offers the dynamic commands published by that plugin (`botCommands` in storage or `contributes.botCommands`).
 *
 * Quick messages are triggered separately with "\" at the start of the composer so they
 * never collide with "/" bot commands on any channel.
 */

export interface SlashCommandItem {
  /** Command name without leading "/". */
  command: string;
  description: string;
  /** When true, Enter/click fills "/cmd " so the user can type/edit arguments instead of auto-sending immediately. */
  needsArgs?: boolean;
  /** Optional inline hint shown next to /command in the popup (e.g. "<câu hỏi>"). */
  argHint?: string;
}

/** Matches "/" at the very start of text with no spaces yet (never triggers on URLs or dates like 28/12/2026). */
export function matchSlashTrigger(textBeforeCursor: string): string | null {
  const m = /^\/([^\s]*)$/.exec(textBeforeCursor);
  return m ? m[1] : null;
}

/** Matches "\\" at the very start of text with no spaces yet (never triggers on Windows paths like C:\\Users). */
export function matchQuickMessageTrigger(textBeforeCursor: string): string | null {
  const m = /^\\([^\s]*)$/.exec(textBeforeCursor);
  return m ? m[1] : null;
}

/** The command being typed ("/Ba" → "ba"); null = the text is something else, or a whole command with words after it. */
export function typedBotCommand(text: string): string | null {
  const match = /^\/(\S*)$/.exec(text);
  return match ? match[1].replace(/@\w*$/, '').toLowerCase() : null;
}

/** Commands to offer for this text: all of them when nothing is being typed (the menu was opened by its button), the typed one first. */
export function suggestBotCommands<T extends { command: string }>(commands: readonly T[], text: string): T[] {
  const typed = typedBotCommand(text);
  if (typed === null) return text.startsWith('/') ? [] : [...commands];
  const matches = commands.filter((item) => item.command.toLowerCase().startsWith(typed));
  return [
    ...matches.filter((item) => item.command.toLowerCase() === typed),
    ...matches.filter((item) => item.command.toLowerCase() !== typed),
  ];
}

/**
 * What Enter and Tab do while the list shows:
 * - For commands with `needsArgs: true` (/hoi, /sau, /task): Enter and Tab both `'fill'` ("/cmd ") so the user can type the question.
 * - For parameterless commands (/trangthai, /duan, /xong, Telegram bot commands): Enter sends at once, Tab fills "/cmd ".
 * - 'stay' = key is consumed with no change.
 * - null = key falls through to normal composer behavior (e.g. Enter sends an already-complete command as typed).
 */
export function botCommandKeyAction(
  key: string,
  picked: string | { command: string; needsArgs?: boolean } | undefined,
  box: { text: string; editing?: boolean },
): 'send' | 'fill' | 'stay' | null {
  const cmdName = typeof picked === 'string' ? picked : picked?.command;
  const needsArgs = typeof picked === 'object' && picked !== null ? !!picked.needsArgs : false;
  const typed = box.editing ? null : typedBotCommand(box.text);
  if (key === 'Enter') {
    if (!cmdName) return null;
    if (needsArgs) return 'fill';
    return cmdName.toLowerCase() === typed ? null : 'send';
  }
  if (key === 'Tab') return cmdName && !box.editing && (typed !== null || !box.text.trim()) ? 'fill' : 'stay';
  return null;
}
