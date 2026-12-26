/**
 * Zagi 4 Plugin Starter — Local Backend
 * Runs inside Zagi's isolated plugin worker with access to `ctx.deplao`.
 */
module.exports = {
  async activate({ deplao, settings }) {
    const shop = settings?.shopName || 'Zagi Shop';
    console.log(`[starter] Activated for ${shop}`);
    await deplao.storage.set('lastActivatedAt', Date.now());
  },

  /** Commands callable from UI via `deplao.backend.call('<name>', payload)` */
  commands: {
    async getSummary(_params, { deplao, settings }) {
      const notes = (await deplao.storage.get('quickNotes')) || {};
      const lastActivatedAt = (await deplao.storage.get('lastActivatedAt')) || null;
      return {
        shopName: settings?.shopName || 'Zagi Shop',
        totalNotes: Object.keys(notes).length,
        lastActivatedAt,
      };
    },

    async getNote({ threadId }, { deplao }) {
      if (!threadId) return { note: '' };
      const notes = (await deplao.storage.get('quickNotes')) || {};
      return { note: notes[threadId] || '' };
    },

    async saveNote({ threadId, note }, { deplao }) {
      if (!threadId) throw new Error('Thiếu threadId');
      const notes = (await deplao.storage.get('quickNotes')) || {};
      notes[threadId] = String(note || '').trim();
      await deplao.storage.set('quickNotes', notes);
      await deplao.ui.notify({
        title: 'Đã lưu ghi chú',
        body: `Đã cập nhật ghi chú cho hội thoại ${threadId}`,
        level: 'info',
      });
      return { ok: true, totalNotes: Object.keys(notes).length };
    },
  },

  /** Custom Workflow nodes declared in manifest `contributes.workflowNodes` */
  nodes: {
    'starter.formatGreeting': async (cfg, _run, { settings }) => {
      const prefix = String(cfg?.prefix || 'Xin chào').trim();
      const name = String(cfg?.customerName || 'bạn').trim();
      const shop = settings?.shopName || 'Zagi Shop';
      return {
        greeting: `${prefix} ${name}! Cảm ơn bạn đã liên hệ ${shop}.`,
      };
    },
  },
};
