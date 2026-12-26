/**
 * Zagi 4 Plugin Starter — Local Backend
 * Runs inside Zagi's isolated plugin worker with access to `ctx.zagi`.
 */
module.exports = {
  async activate({ zagi, settings }) {
    const shop = settings?.shopName || 'Zagi Shop';
    console.log(`[starter] Activated for ${shop}`);
    await zagi.storage.set('lastActivatedAt', Date.now());
  },

  /** Commands callable from UI via `zagi.backend.call('<name>', payload)` */
  commands: {
    async getSummary(_params, { zagi, settings }) {
      const notes = (await zagi.storage.get('quickNotes')) || {};
      const lastActivatedAt = (await zagi.storage.get('lastActivatedAt')) || null;
      return {
        shopName: settings?.shopName || 'Zagi Shop',
        totalNotes: Object.keys(notes).length,
        lastActivatedAt,
      };
    },

    async getNote({ threadId }, { zagi }) {
      if (!threadId) return { note: '' };
      const notes = (await zagi.storage.get('quickNotes')) || {};
      return { note: notes[threadId] || '' };
    },

    async saveNote({ threadId, note }, { zagi }) {
      if (!threadId) throw new Error('Thiếu threadId');
      const notes = (await zagi.storage.get('quickNotes')) || {};
      notes[threadId] = String(note || '').trim();
      await zagi.storage.set('quickNotes', notes);
      await zagi.ui.notify({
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
