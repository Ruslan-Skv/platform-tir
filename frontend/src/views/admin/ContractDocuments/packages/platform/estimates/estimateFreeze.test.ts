import type { ContractEstimatePreset } from '@/shared/api/admin-contract-document-packages';

import { defaultPackageFormData } from '../form/defaults';
import {
  applyEstimatePresetIdsToPackageForm,
  recomputePackageEstimateSnapshots,
} from './applyEstimatePresetIds';
import {
  isPackageEstimateFrozen,
  markPackageEstimateFrozen,
  packageEstimateRecomputeChangesNothing,
} from './estimateFreeze';

function preset(
  id: string,
  total: number,
  additionalMarkupPercent?: number
): ContractEstimatePreset {
  return {
    id,
    title: `Расчёт ${id}`,
    categoryName: 'Ремонт',
    groupId: 'g1',
    ...(additionalMarkupPercent !== undefined ? { additionalMarkupPercent } : {}),
    snapshot: {
      total,
      rooms: [
        {
          name: 'Помещение',
          total,
          lines: [{ name: 'Работа', unit: 'шт.', quantity: 1, price: total, amount: total }],
        },
      ],
    },
  } as unknown as ContractEstimatePreset;
}

describe('estimateFreeze — фиксация осн. сметы подписанного договора', () => {
  it('маркер: пустой или из пробелов — смета не зафиксирована', () => {
    expect(isPackageEstimateFrozen({})).toBe(false);
    expect(isPackageEstimateFrozen({ estimateFrozenAt: '' })).toBe(false);
    expect(isPackageEstimateFrozen({ estimateFrozenAt: '  ' })).toBe(false);
    expect(isPackageEstimateFrozen({ estimateFrozenAt: '2026-12-12T10:00:00.000Z' })).toBe(true);
  });

  it('markPackageEstimateFrozen ставит маркер, не трогая остальную форму', () => {
    const form = defaultPackageFormData();
    const marked = markPackageEstimateFrozen(form, '2026-12-12T10:00:00.000Z');
    expect(marked.estimateFrozenAt).toBe('2026-12-12T10:00:00.000Z');
    expect(marked.estimate).toBe(form.estimate);
    expect(marked.contract).toBe(form.contract);
    expect(form.estimateFrozenAt).toBeUndefined();
  });

  describe('packageEstimateRecomputeChangesNothing', () => {
    it('пересчёт по неизменившемуся расчёту ничего не меняет', () => {
      const withEstimate = applyEstimatePresetIdsToPackageForm(
        defaultPackageFormData(),
        ['p1'],
        [preset('p1', 1000)]
      );
      // Так сохранённая форма приходит с сервера: другой порядок ключей в JSON.
      const stored = JSON.parse(
        JSON.stringify({
          ...withEstimate,
          estimate: {
            snapshot: withEstimate.estimate.snapshot,
            notes: withEstimate.estimate.notes,
            selectedPresetIds: withEstimate.estimate.selectedPresetIds,
            selectedPresetId: withEstimate.estimate.selectedPresetId,
          },
        })
      ) as typeof withEstimate;
      const recomputed = recomputePackageEstimateSnapshots(
        stored,
        ['p1'],
        [preset('p1', 1000)],
        []
      );

      expect(packageEstimateRecomputeChangesNothing(stored, recomputed)).toBe(true);
    });

    it('изменившаяся наценка расчёта меняет смету и суммы договора', () => {
      const stored = applyEstimatePresetIdsToPackageForm(
        defaultPackageFormData(),
        ['p1'],
        [preset('p1', 1000)]
      );
      const recomputed = recomputePackageEstimateSnapshots(
        stored,
        ['p1'],
        [preset('p1', 1000, 10)],
        []
      );

      expect(packageEstimateRecomputeChangesNothing(stored, recomputed)).toBe(false);
    });

    it('расхождение только в примечании сметы (не в суммах) тоже считается изменением', () => {
      const stored = applyEstimatePresetIdsToPackageForm(
        defaultPackageFormData(),
        ['p1'],
        [preset('p1', 1000)]
      );
      const renamed = { ...preset('p1', 1000), title: 'Расчёт переименован' };
      const recomputed = recomputePackageEstimateSnapshots(stored, ['p1'], [renamed], []);

      expect(recomputed.estimate.snapshot).toEqual(stored.estimate.snapshot);
      expect(recomputed.estimate.notes).not.toBe(stored.estimate.notes);
      expect(packageEstimateRecomputeChangesNothing(stored, recomputed)).toBe(false);
    });

    it('изменившаяся сумма договора при той же смете считается изменением', () => {
      const stored = applyEstimatePresetIdsToPackageForm(
        defaultPackageFormData(),
        ['p1'],
        [preset('p1', 1000)]
      );
      const edited = { ...stored, contract: { ...stored.contract, totalAmount: '999' } };

      expect(packageEstimateRecomputeChangesNothing(stored, edited)).toBe(false);
    });
  });
});
