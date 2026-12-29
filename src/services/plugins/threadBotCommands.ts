import { tr } from '../../shared/i18n';

export interface PluginStorageRow {
  plugin_id: string;
  key: string;
  value_json: string;
}

export interface ThreadBotCommandItem {
  command: string;
  description: string;
  needsArgs?: boolean;
  argHint?: string;
}

export interface ThreadBotResolution {
  attached: boolean;
  assistantName: string;
  commands: ThreadBotCommandItem[];
}

function interpolateAssistantName(text: string | undefined, assistantName: string): string {
  if (!text) return '';
  return String(text)
    .replace(/\{\{\s*(?:name|assistantName)\s*\}\}/g, assistantName)
    .trim();
}

function normalizeDynamicCommand(raw: any, assistantName: string): ThreadBotCommandItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const cmd = String(raw.command || '').trim().replace(/^\/+/, '').split(/\s+/)[0];
  if (!cmd || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,39}$/.test(cmd)) return null;
  const description = interpolateAssistantName(String(raw.description || ''), assistantName);
  if (!description) return null;
  const argHint = interpolateAssistantName(raw.argHint ? String(raw.argHint) : '', assistantName);
  return {
    command: cmd,
    description,
    needsArgs: raw.needsArgs !== undefined ? Boolean(raw.needsArgs) : true,
    ...(argHint ? { argHint } : {}),
  };
}

/**
 * Resolves the attached AI assistant & its dynamic slash commands for a given conversation
 * directly from SQLite `plugin_storage` rows (`groups`, `assistants`, `botCommands`) and
 * plugin manifests (`contributes.botCommands`). Zero hardcoded command lists: whatever commands
 * a plugin declares or publishes at runtime appear automatically in the "/" composer menu.
 */
export function resolveThreadBotFromStorage(
  rows: readonly PluginStorageRow[],
  params: {
    accountId: string;
    threadId: string;
    topicId?: string | number | null;
    enabledPluginIds?: ReadonlySet<string>;
    manifestCommandsByPlugin?: ReadonlyMap<string, readonly any[]>;
  },
): ThreadBotResolution {
  const accountId = String(params.accountId || '').trim();
  const threadId = String(params.threadId || '').trim();
  const topicId = params.topicId !== undefined && params.topicId !== null ? String(params.topicId).trim() : '';
  if (!accountId || !threadId) {
    return { attached: false, assistantName: '', commands: [] };
  }

  const byPlugin = new Map<string, { groups?: any[]; assistants?: any[]; botCommands?: any[] }>();
  for (const row of rows) {
    if (!row?.plugin_id) continue;
    if (params.enabledPluginIds && !params.enabledPluginIds.has(row.plugin_id)) continue;
    let parsed: any = null;
    try {
      parsed = JSON.parse(row.value_json);
    } catch {
      continue;
    }
    if (!Array.isArray(parsed)) continue;
    let bucket = byPlugin.get(row.plugin_id);
    if (!bucket) {
      bucket = {};
      byPlugin.set(row.plugin_id, bucket);
    }
    if (row.key === 'groups') bucket.groups = parsed;
    else if (row.key === 'assistants') bucket.assistants = parsed;
    else if (row.key === 'botCommands') bucket.botCommands = parsed;
  }

  for (const [pluginId, bucket] of byPlugin.entries()) {
    if (!Array.isArray(bucket.groups) || bucket.groups.length === 0) continue;
    const binding = bucket.groups.find((g: any) =>
      g
      && !g.paused
      && String(g.accountId || '').trim() === accountId
      && String(g.threadId || '').trim() === threadId
      && (!g.topicId || String(g.topicId).trim() === topicId),
    );
    if (!binding) continue;

    const assistant = Array.isArray(bucket.assistants)
      ? bucket.assistants.find((a: any) => a && a.id === binding.assistantId)
      : null;
    if (assistant?.paused) continue;

    const assistantName = String(binding.botName || assistant?.name || 'AI').trim();
    const commands: ThreadBotCommandItem[] = [];
    const seen = new Set<string>();

    const pushCmd = (item: ThreadBotCommandItem | null) => {
      if (!item) return;
      const key = item.command.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      commands.push(item);
    };

    // 1. Optional per-conversation "/<mentionName>" shortcut (e.g. "/bao_cao_tong_hop")
    const mentionRaw = String(binding.mentionName || '').trim();
    if (mentionRaw.startsWith('/') && mentionRaw.length > 1) {
      const slugCmd = mentionRaw.slice(1).split(/\s+/)[0];
      if (slugCmd) {
        pushCmd({
          command: slugCmd,
          argHint: tr('<nội dung>'),
          description: tr('Gọi trực tiếp trợ lý {{name}}', { name: assistantName }),
          needsArgs: true,
        });
      }
    }

    // 2. Dynamic command source priority:
    //    binding.botCommands -> assistant.botCommands -> plugin_storage['botCommands'] -> manifest.contributes.botCommands
    const rawDynamicList: readonly any[] =
      (Array.isArray(binding.botCommands) && binding.botCommands.length ? binding.botCommands : null)
      || (Array.isArray(assistant?.botCommands) && assistant.botCommands.length ? assistant.botCommands : null)
      || (Array.isArray(bucket.botCommands) && bucket.botCommands.length ? bucket.botCommands : null)
      || params.manifestCommandsByPlugin?.get(pluginId)
      || [];

    for (const raw of rawDynamicList) {
      pushCmd(normalizeDynamicCommand(raw, assistantName));
    }

    return { attached: true, assistantName, commands };
  }

  return { attached: false, assistantName: '', commands: [] };
}
