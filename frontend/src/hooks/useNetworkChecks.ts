import { checkTime } from '@/utils/checkTime';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { checkRuleOnBackend } from '@/services/networkTester';
import type { DynamicMatrixRow } from '@/types/matrix';
import { useMatrixStore } from '@/store/useMatrixStore';
import { resetCheck, ruleKey } from '@/utils/rowState';
import { updateRow } from './useMatrixEditor';

let requestSequence = 0;

export function useCheckRowMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (row: DynamicMatrixRow) => {
      useMatrixStore.getState().setUiError(null);

      const request = ++requestSequence;
      const key = ruleKey(row.meta);
      let started = false;
      updateRow(queryClient, row, (current) => {
        if (ruleKey(current.meta) !== key) return current;
        started = true;
        return { ...resetCheck(current), checkStatus: 'checking', checkRequest: request };
      });
      if (!started) return;
      const finish = (changes: Partial<DynamicMatrixRow>) =>
        updateRow(queryClient, row, (current) =>
          current.checkRequest === request && ruleKey(current.meta) === key
            ? { ...current, ...changes, checkRequest: undefined }
            : current
        );

      try {
        const result = await checkRuleOnBackend(row);
        const checkedAt = result.checkedAt || checkTime.format();

        finish({
          checkStatus: result.status,
          checkMode: result.mode,
          socketResults: result.socketResults,
          checkLog: result.log,
          errorMessage: undefined,
          lastCheckedAt: checkedAt,
        });

        return result;
      } catch (err: any) {
        const errorMsg = err?.message || 'Неизвестная ошибка при проверке правила';
        const checkedAt = checkTime.format();

        finish({
          checkStatus: 'error',
          socketResults: [],
          errorMessage: errorMsg,
          checkLog: `[${checkedAt}] ОШИБКА ВЫПОЛНЕНИЯ ЗАПРОСА\n${errorMsg}`,
          lastCheckedAt: checkedAt,
        });

        useMatrixStore.getState().setUiError(errorMsg);
        throw err;
      }
    },
  });
}

export function useCheckBatchMutation() {
  const { mutateAsync: checkSingleRow } = useCheckRowMutation();

  return useMutation({
    mutationFn: async (rows: DynamicMatrixRow[]) => {
      const testable = rows.filter((r) => r.meta.isTestable);
      for (let i = 0; i < testable.length; i += 4) {
        const batch = testable.slice(i, i + 4);
        await Promise.allSettled(batch.map((r) => checkSingleRow(r)));
      }
    },
  });
}
