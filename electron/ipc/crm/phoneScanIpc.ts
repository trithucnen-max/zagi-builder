import { ipcMain } from 'electron';
import PhoneScanService from '../../../src/services/crm/phoneScan/PhoneScanService';
import WorkspaceManager from '../../../src/utils/app/WorkspaceManager';
import { proxyToBossWithResult } from '../network/proxyHelper';
import type { CreatePhoneScanBatchInput } from '../../../src/shared/crm/phoneScanTypes';

function isEmployeeMode(): boolean {
  try {
    const activeWs = WorkspaceManager.getInstance().getActiveWorkspace();
    if (activeWs?.type === 'remote') return true;
  } catch {}
  return false;
}

export function registerPhoneScanIpc(): void {
  ipcMain.handle('crm:getPhoneScanBatches', async (_e, params: { accountIds?: string[] } = {}) => {
    try {
      if (isEmployeeMode()) return await proxyToBossWithResult('crm:getPhoneScanBatches', params);
      const batches = PhoneScanService.getInstance().getBatches(params?.accountIds);
      return { success: true, batches };
    } catch (e: any) {
      return { success: false, error: e.message, batches: [] };
    }
  });

  ipcMain.handle(
    'crm:getPhoneScanOverallStats',
    async (_e, params: { startDate?: number; endDate?: number; accountIds?: string[] } = {}) => {
      try {
        if (isEmployeeMode()) return await proxyToBossWithResult('crm:getPhoneScanOverallStats', params);
        const stats = PhoneScanService.getInstance().getOverallStats(params);
        return { success: true, stats };
      } catch (e: any) {
        return { success: false, error: e.message };
      }
    }
  );

  ipcMain.handle(
    'crm:getPhoneScanItems',
    async (
      _e,
      params: {
        batchId: number;
        limit?: number;
        offset?: number;
        status?: string;
        scannedByAccountId?: string;
        search?: string;
      }
    ) => {
      try {
        if (isEmployeeMode()) return await proxyToBossWithResult('crm:getPhoneScanItems', params);
        const res = PhoneScanService.getInstance().getItems(params);
        return { success: true, ...res };
      } catch (e: any) {
        return { success: false, error: e.message, items: [], total: 0 };
      }
    }
  );

  ipcMain.handle('crm:createPhoneScanBatch', async (_e, params: CreatePhoneScanBatchInput) => {
    try {
      if (isEmployeeMode()) return await proxyToBossWithResult('crm:createPhoneScanBatch', params);
      const svc = PhoneScanService.getInstance();
      const result = svc.createBatch(params);
      if (result.status === 'active' && result.totalInserted > 0) {
        svc.triggerImmediateScan().catch(() => {});
      }
      return { success: true, ...result };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('crm:deletePhoneScanBatch', async (_e, params: { batchId: number }) => {
    try {
      if (isEmployeeMode()) return await proxyToBossWithResult('crm:deletePhoneScanBatch', params);
      PhoneScanService.getInstance().deleteBatch(Number(params.batchId));
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle(
    'crm:updatePhoneScanBatchStatus',
    async (_e, params: { batchId: number; status: 'active' | 'queued' | 'paused'; pauseReason?: any }) => {
      try {
        if (isEmployeeMode()) return await proxyToBossWithResult('crm:updatePhoneScanBatchStatus', params);
        const svc = PhoneScanService.getInstance();
        svc.updateBatchStatus(Number(params.batchId), params.status, params.pauseReason ?? null);
        if (params.status === 'active') {
          svc.triggerImmediateScan().catch(() => {});
        }
        return { success: true };
      } catch (e: any) {
        return { success: false, error: e.message };
      }
    }
  );

  ipcMain.handle('crm:startPhoneScanImmediate', async () => {
    try {
      if (isEmployeeMode()) return await proxyToBossWithResult('crm:startPhoneScanImmediate', {});
      PhoneScanService.getInstance().triggerImmediateScan().catch(() => {});
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('crm:getPhoneScanLimitStatus', async () => {
    try {
      if (isEmployeeMode()) return await proxyToBossWithResult('crm:getPhoneScanLimitStatus', {});
      const accounts = PhoneScanService.getInstance().getAccountLimitStatus();
      return { success: true, accounts };
    } catch (e: any) {
      return { success: false, error: e.message, accounts: [] };
    }
  });

  ipcMain.handle('crm:clearPhoneScanAccountCooldown', async (_e, params: { accountId: string }) => {
    try {
      if (isEmployeeMode()) return await proxyToBossWithResult('crm:clearPhoneScanAccountCooldown', params);
      PhoneScanService.getInstance().clearAccountCooldown(String(params.accountId));
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('crm:updatePhoneScanBatchPriority', async (_e, params: { batchId: number; priority: number }) => {
    try {
      if (isEmployeeMode()) return await proxyToBossWithResult('crm:updatePhoneScanBatchPriority', params);
      PhoneScanService.getInstance().getRepository().updateBatchPriority(Number(params.batchId), Number(params.priority));
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle('crm:reorderPhoneScanBatches', async (_e, params: { orderedBatchIds: number[] }) => {
    try {
      if (isEmployeeMode()) return await proxyToBossWithResult('crm:reorderPhoneScanBatches', params);
      PhoneScanService.getInstance().getRepository().reorderBatches(params.orderedBatchIds || []);
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  });

  ipcMain.handle(
    'crm:createDraftCampaignFromPhoneScan',
    async (
      _e,
      params: {
        batchId: number;
        ownerAccountId: string;
        campaignName?: string;
        templateMessage?: string;
        delaySeconds?: number;
      }
    ) => {
      try {
        if (isEmployeeMode()) return await proxyToBossWithResult('crm:createDraftCampaignFromPhoneScan', params);
        const res = PhoneScanService.getInstance().createDraftCampaignFromBatch(params);
        return { success: true, ...res };
      } catch (e: any) {
        return { success: false, error: e.message };
      }
    }
  );
}
