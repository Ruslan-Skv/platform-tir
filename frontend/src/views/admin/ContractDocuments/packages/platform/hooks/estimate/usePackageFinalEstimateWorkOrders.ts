'use client';

import { useEffect, useMemo } from 'react';

import type { InstallerMaster } from '@/shared/api/admin-crm';
import type { ResolvedInstallerGrade } from '@/shared/lib/installer-grades';

import { ceilingsCornersQtyByCeiling } from '../../../families/product-like/ceilings/ceilingsSpecification';
import { normalizeWindowsWorkOrderMarkupPercent } from '../../../families/product-like/print/productWorkOrder';
import {
  type FinalEstimateSummaryRow,
  type InstallerGradePercent,
  applyFinalEstimateDiscountToRowAmount,
  buildFinalEstimateDiscountFactors,
  buildFinalEstimateSummary,
  normalizeWorkOrderGrade,
  parseInstallerGradePercent,
  parsePercentForWorkOrder,
} from '../../editor/shared/finalEstimateSummary';
import type { EstimateEmbedSection } from '../../estimates/packageEstimateDocPrintEmbedHtml';
import { parsePackageContractDiscountPercent } from '../../form/packageContractDiscount';
import type { PackageFormData } from '../../form/packageForm';

export type UsePackageFinalEstimateWorkOrdersOptions = {
  form: PackageFormData;
  selectedEstimateSections: EstimateEmbedSection[];
  isProductDirectionPackage: boolean;
  windowsWorkOrderMarkupPercent: number;
  /** Стоимость одного угла в заказ-наряде потолков, ₽; null — не задана, блок «Углы» не добавляется. */
  ceilingsWorkOrderCornerPrice?: number | null;
  selectedInstallers: InstallerMaster[];
  selectedInstallersById: Map<string, InstallerMaster>;
  /**
   * Разряд каждого прикреплённого мастера в этом договоре (переопределение для договора либо
   * разряд справочника на дату прикрепления); мастера нет в карте — разряд из поля заказ-наряда.
   */
  installerGradesById: Map<string, ResolvedInstallerGrade>;
  activeFinalWorkOrderDocId: string;
  setActiveFinalWorkOrderDocId: (id: string) => void;
};

/** Префикс ключей строк «Углы» (из спецификации потолков) в заказ-нарядах; ключ — `префикс::помещение`. */
export const CEILINGS_CORNERS_WORK_ORDER_LINE_KEY = 'ceilings-corners';

export function usePackageFinalEstimateWorkOrders({
  form,
  selectedEstimateSections,
  isProductDirectionPackage,
  windowsWorkOrderMarkupPercent,
  ceilingsWorkOrderCornerPrice,
  selectedInstallers,
  selectedInstallersById,
  installerGradesById,
  activeFinalWorkOrderDocId,
  setActiveFinalWorkOrderDocId,
}: UsePackageFinalEstimateWorkOrdersOptions) {
  const finalEstimateSummary = useMemo(() => buildFinalEstimateSummary(form), [form]);

  const contractDiscountPercentParsed = useMemo(
    () => parsePackageContractDiscountPercent(form.contract.discountPercent),
    [form.contract.discountPercent]
  );

  // Скидка части строки зависит от источника: смета договора — договоровая, Д/с — своя.
  const finalEstimateDiscountFactors = useMemo(
    () => buildFinalEstimateDiscountFactors(form),
    [form]
  );

  const finalEstimateTotalAfterDiscount = useMemo(
    () =>
      finalEstimateSummary.rows.reduce(
        (sum, row) =>
          sum + applyFinalEstimateDiscountToRowAmount(row, finalEstimateDiscountFactors.factorFor),
        0
      ),
    [finalEstimateSummary.rows, finalEstimateDiscountFactors]
  );

  const finalEstimateRooms = useMemo(() => {
    const roomMap = new Map<
      string,
      {
        name: string;
        total: number;
        lines: Array<{
          key: string;
          name: string;
          unit: string;
          quantity: number;
          price: number;
          amount: number;
          includedQuantity: number;
          excludedQuantity: number;
          sourceAmounts: FinalEstimateSummaryRow['sourceAmounts'];
        }>;
      }
    >();
    for (const row of finalEstimateSummary.rows) {
      const room = roomMap.get(row.roomName) ?? {
        name: row.roomName,
        total: 0,
        lines: [],
      };
      const price = row.quantity > 0 ? row.amount / row.quantity : 0;
      room.lines.push({
        key: row.key,
        name: row.workName,
        unit: row.unit,
        quantity: row.quantity,
        price,
        amount: row.amount,
        includedQuantity: row.includedQuantity,
        excludedQuantity: row.excludedQuantity,
        sourceAmounts: row.sourceAmounts,
      });
      room.total += row.amount;
      roomMap.set(row.roomName, room);
    }
    return [...roomMap.values()];
  }, [finalEstimateSummary.rows]);

  /**
   * Потолки: строки «Углы» по помещениям заказ-наряда — кол-во из спецификации
   * (блок «Доп.»), i-й потолок спецификации ↔ i-е помещение сметы (лишние потолки —
   * в последнее помещение; без помещений — блок «Доп. работы»).
   * Цена за штуку из настроек наценок; цена окончательная (без наценки/скидки).
   */
  const ceilingsCornersByRoom = useMemo(() => {
    if (!isProductDirectionPackage) return [];
    if (ceilingsWorkOrderCornerPrice == null || ceilingsWorkOrderCornerPrice <= 0) return [];
    const qtysByCeiling = ceilingsCornersQtyByCeiling(form.ceilingsSpecification);
    if (!qtysByCeiling.some((qty) => qty > 0)) return [];
    const roomNames =
      finalEstimateRooms.length > 0 ? finalEstimateRooms.map((room) => room.name) : ['Доп. работы'];
    const qtyByRoom = new Map<string, number>();
    qtysByCeiling.forEach((qty, ceilingIdx) => {
      if (!(qty > 0)) return;
      const roomName = roomNames[Math.min(ceilingIdx, roomNames.length - 1)]!;
      qtyByRoom.set(roomName, (qtyByRoom.get(roomName) ?? 0) + qty);
    });
    return [...qtyByRoom.entries()].map(([roomName, quantity]) => ({
      roomName,
      key: `${CEILINGS_CORNERS_WORK_ORDER_LINE_KEY}::${roomName}`,
      quantity,
      price: ceilingsWorkOrderCornerPrice,
      amount: quantity * ceilingsWorkOrderCornerPrice,
    }));
  }, [
    isProductDirectionPackage,
    ceilingsWorkOrderCornerPrice,
    form.ceilingsSpecification,
    finalEstimateRooms,
  ]);

  const interactiveFinalEstimateSections = useMemo(() => {
    const rowByKey = new Map(
      finalEstimateSummary.rows.map((row) => [
        row.key,
        {
          ...row,
          installerId: form.finalEstimateInstallerAssignments[row.key]?.installerId ?? '',
        },
      ])
    );
    const consumed = new Set<string>();
    const sections: Array<{
      categoryName: string;
      rooms: Array<{
        name: string;
        lines: Array<{
          key: string;
          workName: string;
          unit: string;
          quantity: number;
          amount: number;
          installerId: string;
        }>;
      }>;
    }> = [];

    for (const section of selectedEstimateSections) {
      const rooms = section.rooms
        .map((room) => {
          const lines = room.lines
            .map((line) => {
              const key = `${room.name}::${line.name}::${line.unit}`;
              const row = rowByKey.get(key);
              if (!row || consumed.has(key)) return null;
              consumed.add(key);
              return {
                key: row.key,
                workName: row.workName,
                unit: row.unit,
                quantity: row.quantity,
                amount: row.amount,
                installerId: row.installerId,
              };
            })
            .filter(
              (
                row
              ): row is {
                key: string;
                workName: string;
                unit: string;
                quantity: number;
                amount: number;
                installerId: string;
              } => Boolean(row)
            );
          if (lines.length === 0) return null;
          return { name: room.name, lines };
        })
        .filter(
          (
            room
          ): room is {
            name: string;
            lines: Array<{
              key: string;
              workName: string;
              unit: string;
              quantity: number;
              amount: number;
              installerId: string;
            }>;
          } => Boolean(room)
        );
      if (rooms.length > 0) {
        sections.push({ categoryName: section.categoryName, rooms });
      }
    }

    const ungroupedByRoom = new Map<
      string,
      Array<{
        key: string;
        workName: string;
        unit: string;
        quantity: number;
        amount: number;
        installerId: string;
      }>
    >();
    for (const row of rowByKey.values()) {
      if (consumed.has(row.key)) continue;
      const roomLines = ungroupedByRoom.get(row.roomName) ?? [];
      roomLines.push({
        key: row.key,
        workName: row.workName,
        unit: row.unit,
        quantity: row.quantity,
        amount: row.amount,
        installerId: row.installerId,
      });
      ungroupedByRoom.set(row.roomName, roomLines);
    }
    if (ungroupedByRoom.size > 0) {
      sections.push({
        categoryName: '—',
        rooms: [...ungroupedByRoom.entries()].map(([name, lines]) => ({ name, lines })),
      });
    }
    /**
     * Потолки: строка «Углы» — в помещение интерактивного счёт-заказа по порядку
     * потолков спецификации (первое вхождение комнаты по категориям);
     * комнаты без пары в категориях — в отдельную категорию «Доп. работы».
     */
    if (ceilingsCornersByRoom.length > 0) {
      const unmatched: typeof ceilingsCornersByRoom = [];
      for (const corners of ceilingsCornersByRoom) {
        const cornersLine = {
          key: corners.key,
          workName: 'Углы',
          unit: 'шт',
          quantity: corners.quantity,
          amount: corners.amount,
          installerId: form.finalEstimateInstallerAssignments[corners.key]?.installerId ?? '',
        };
        let matched = false;
        for (let s = 0; s < sections.length && !matched; s++) {
          const section = sections[s]!;
          const roomIdx = section.rooms.findIndex((room) => room.name === corners.roomName);
          if (roomIdx < 0) continue;
          sections[s] = {
            ...section,
            rooms: section.rooms.map((room, idx) =>
              idx === roomIdx ? { ...room, lines: [...room.lines, cornersLine] } : room
            ),
          };
          matched = true;
        }
        if (!matched) unmatched.push(corners);
      }
      if (unmatched.length > 0) {
        sections.push({
          categoryName: 'Доп. работы',
          rooms: [
            {
              name: 'Доп. работы',
              lines: unmatched.map((corners) => ({
                key: corners.key,
                workName: 'Углы',
                unit: 'шт',
                quantity: corners.quantity,
                amount: corners.amount,
                installerId: form.finalEstimateInstallerAssignments[corners.key]?.installerId ?? '',
              })),
            },
          ],
        });
      }
    }
    return sections;
  }, [
    finalEstimateSummary.rows,
    form.finalEstimateInstallerAssignments,
    selectedEstimateSections,
    ceilingsCornersByRoom,
  ]);

  const unassignedInteractiveRowsCount = useMemo(() => {
    const unassigned = finalEstimateSummary.rows.filter(
      (row) => !form.finalEstimateInstallerAssignments[row.key]?.installerId
    ).length;
    const cornersUnassigned = ceilingsCornersByRoom.filter(
      (corners) => !form.finalEstimateInstallerAssignments[corners.key]?.installerId
    ).length;
    return unassigned + cornersUnassigned;
  }, [finalEstimateSummary.rows, form.finalEstimateInstallerAssignments, ceilingsCornersByRoom]);

  const finalWorkOrderComputed = useMemo(() => {
    const { factorFor: discountFactorFor } = finalEstimateDiscountFactors;
    const windowsMarkupFactor = isProductDirectionPackage
      ? 1 - normalizeWindowsWorkOrderMarkupPercent(windowsWorkOrderMarkupPercent) / 100
      : 1;
    const taxPercent = isProductDirectionPackage
      ? 0
      : parsePercentForWorkOrder(form.workOrder.taxPercent);
    const markupPercent = isProductDirectionPackage
      ? normalizeWindowsWorkOrderMarkupPercent(windowsWorkOrderMarkupPercent)
      : parsePercentForWorkOrder(form.workOrder.markupPercent);
    const fallbackGradeIncreasePercent = isProductDirectionPackage
      ? 0
      : normalizeWorkOrderGrade(form.workOrder.gradeIncreasePercent);
    const roomTotals: number[] = [];
    const installerTotalsMap = new Map<
      string,
      {
        installer: InstallerMaster;
        gradeIncreasePercent: InstallerGradePercent;
        lineCount: number;
        total: number;
      }
    >();
    const rooms = finalEstimateRooms.map((room) => {
      const lines = room.lines.map((line) => {
        const assignedInstallerId =
          form.finalEstimateInstallerAssignments[line.key]?.installerId ?? '';
        const assignedInstaller = selectedInstallersById.get(assignedInstallerId) ?? null;
        // Как на бэкенде (rowGradePercent): разряд — переопределение для договора либо разряд
        // справочника на дату прикрепления мастера; у мастера без истории разряда — из поля заказ-наряда.
        const resolvedGrade = installerGradesById.get(assignedInstallerId);
        const gradeIncreasePercent = isProductDirectionPackage
          ? 0
          : resolvedGrade
            ? parseInstallerGradePercent(resolvedGrade.grade)
            : fallbackGradeIncreasePercent;
        const gradeFactor = isProductDirectionPackage ? 1 : 1 + gradeIncreasePercent / 100;
        // Скидка — по источнику каждой части строки (смета договора / Д/с со своей скидкой),
        // затем как раньше: налог, наценка, разряд.
        const amountAfterDiscount = applyFinalEstimateDiscountToRowAmount(line, discountFactorFor);
        const priceFactor = isProductDirectionPackage
          ? windowsMarkupFactor
          : (1 - taxPercent / 100) * (1 - markupPercent / 100) * gradeFactor;
        const adjustedAmount = amountAfterDiscount * priceFactor;
        const adjustedPrice = line.quantity > 0 ? adjustedAmount / line.quantity : 0;
        if (assignedInstaller) {
          const prev = installerTotalsMap.get(assignedInstaller.id) ?? {
            installer: assignedInstaller,
            gradeIncreasePercent,
            lineCount: 0,
            total: 0,
          };
          prev.lineCount += 1;
          prev.total += adjustedAmount;
          installerTotalsMap.set(assignedInstaller.id, prev);
        }
        return {
          ...line,
          adjustedPrice,
          adjustedAmount,
          installerId: assignedInstaller?.id ?? '',
          installerFullName: assignedInstaller?.fullName ?? '',
          installerGrade: assignedInstaller?.grade ?? '',
          installerGradeIncreasePercent: gradeIncreasePercent,
        };
      });
      const adjustedTotal = lines.reduce((sum, line) => sum + line.adjustedAmount, 0);
      roomTotals.push(adjustedTotal);
      return { ...room, lines, adjustedTotal };
    });
    /**
     * Потолки: строки «Углы» по помещениям (i-й потолок спецификации ↔ i-е помещение) —
     * обычные позиции заказ-наряда (можно назначить мастера);
     * цена из настроек окончательная — без скидки и наценки заказ-наряда.
     */
    const cornersLines = ceilingsCornersByRoom.map((corners) => {
      const assignedInstallerId =
        form.finalEstimateInstallerAssignments[corners.key]?.installerId?.trim() ?? '';
      const assignedInstaller = assignedInstallerId
        ? (selectedInstallersById.get(assignedInstallerId) ?? null)
        : null;
      return {
        roomName: corners.roomName,
        line: {
          key: corners.key,
          name: 'Углы',
          unit: 'шт',
          quantity: corners.quantity,
          price: corners.price,
          amount: corners.amount,
          includedQuantity: corners.quantity,
          excludedQuantity: 0,
          sourceAmounts: [] as FinalEstimateSummaryRow['sourceAmounts'],
          adjustedPrice: corners.price,
          adjustedAmount: corners.amount,
          installerId: assignedInstaller?.id ?? '',
          installerFullName: assignedInstaller?.fullName ?? '',
          installerGrade: assignedInstaller?.grade ?? '',
          installerGradeIncreasePercent: 0 as InstallerGradePercent,
        },
        assignedInstaller,
      };
    });
    for (const { line, assignedInstaller } of cornersLines) {
      if (!assignedInstaller) continue;
      const prev = installerTotalsMap.get(assignedInstaller.id) ?? {
        installer: assignedInstaller,
        gradeIncreasePercent: 0 as InstallerGradePercent,
        lineCount: 0,
        total: 0,
      };
      prev.lineCount += 1;
      prev.total += line.adjustedAmount;
      installerTotalsMap.set(assignedInstaller.id, prev);
    }
    /** Строка «Углы» — в своё помещение заказ-наряда (без пары — в блок «Доп. работы»). */
    const cornersByRoomName = new Map(cornersLines.map((x) => [x.roomName, x.line]));
    const unmatchedCorners = cornersLines
      .filter((x) => !rooms.some((room) => room.name === x.roomName))
      .map((x) => x.line);
    const roomsWithCorners = (() => {
      const patched = rooms.map((room) => {
        const cornersLine = cornersByRoomName.get(room.name);
        if (!cornersLine) return room;
        return {
          ...room,
          lines: [...room.lines, cornersLine],
          total: room.total + cornersLine.amount,
          adjustedTotal: room.adjustedTotal + cornersLine.amount,
        };
      });
      if (unmatchedCorners.length === 0) return patched;
      return [
        ...patched,
        {
          name: 'Доп. работы',
          total: unmatchedCorners.reduce((sum, line) => sum + line.amount, 0),
          adjustedTotal: unmatchedCorners.reduce((sum, line) => sum + line.adjustedAmount, 0),
          lines: unmatchedCorners,
        },
      ];
    })();
    const cornersTotal = cornersLines.reduce((sum, x) => sum + x.line.amount, 0);
    const total = roomTotals.reduce((sum, x) => sum + x, 0) + cornersTotal;
    const installerTotals = [...installerTotalsMap.values()].sort((a, b) =>
      a.installer.fullName.localeCompare(b.installer.fullName, 'ru')
    );
    return { rooms: roomsWithCorners, total, installerTotals };
  }, [
    finalEstimateRooms,
    isProductDirectionPackage,
    windowsWorkOrderMarkupPercent,
    ceilingsCornersByRoom,
    form.workOrder.taxPercent,
    form.workOrder.markupPercent,
    form.workOrder.gradeIncreasePercent,
    finalEstimateDiscountFactors,
    form.finalEstimateInstallerAssignments,
    selectedInstallersById,
    installerGradesById,
  ]);

  const finalWorkOrderCategorySections = useMemo(() => {
    const adjustedByKey = new Map<
      string,
      {
        adjustedAmount: number;
        quantity: number;
        unit: string;
      }
    >();
    for (const room of finalWorkOrderComputed.rooms) {
      for (const line of room.lines) {
        adjustedByKey.set(line.key, {
          adjustedAmount: line.adjustedAmount,
          quantity: line.quantity,
          unit: line.unit,
        });
      }
    }
    const sectionsFromEstimate = interactiveFinalEstimateSections
      .map((section) => {
        const rooms = section.rooms
          .map((room) => {
            const lines = room.lines
              .map((line) => {
                const adjusted = adjustedByKey.get(line.key);
                if (!adjusted) return null;
                return {
                  ...line,
                  adjustedAmount: adjusted.adjustedAmount,
                  quantity: adjusted.quantity,
                  unit: adjusted.unit,
                };
              })
              .filter(
                (
                  line
                ): line is {
                  key: string;
                  workName: string;
                  unit: string;
                  quantity: number;
                  amount: number;
                  installerId: string;
                  adjustedAmount: number;
                } => Boolean(line)
              );
            if (lines.length === 0) return null;
            return {
              ...room,
              lines,
              adjustedTotal: lines.reduce((sum, line) => sum + line.adjustedAmount, 0),
            };
          })
          .filter(
            (
              room
            ): room is {
              name: string;
              lines: Array<{
                key: string;
                workName: string;
                unit: string;
                quantity: number;
                amount: number;
                installerId: string;
                adjustedAmount: number;
              }>;
              adjustedTotal: number;
            } => Boolean(room)
          );
        if (rooms.length === 0) return null;
        return {
          categoryName: section.categoryName,
          rooms,
          adjustedTotal: rooms.reduce((sum, room) => sum + room.adjustedTotal, 0),
        };
      })
      .filter(
        (
          section
        ): section is {
          categoryName: string;
          rooms: Array<{
            name: string;
            lines: Array<{
              key: string;
              workName: string;
              unit: string;
              quantity: number;
              amount: number;
              installerId: string;
              adjustedAmount: number;
            }>;
            adjustedTotal: number;
          }>;
          adjustedTotal: number;
        } => Boolean(section)
      );
    /**
     * Потолки: строки «Углы» приходят в категории из интерактивного счёт-заказа;
     * fallback «Доп. работы» — для строк, не нашедших свою комнату в категориях.
     */
    const matchedCornerKeys = new Set(
      sectionsFromEstimate.flatMap((section) =>
        section.rooms.flatMap((room) => room.lines.map((line) => line.key))
      )
    );
    const unmatchedCorners = ceilingsCornersByRoom.filter(
      (corners) => !matchedCornerKeys.has(corners.key)
    );
    if (unmatchedCorners.length === 0) return sectionsFromEstimate;
    return [
      ...sectionsFromEstimate,
      {
        categoryName: 'Доп. работы',
        rooms: [
          {
            name: 'Доп. работы',
            lines: unmatchedCorners.map((corners) => ({
              key: corners.key,
              workName: 'Углы',
              unit: 'шт',
              quantity: corners.quantity,
              amount: corners.amount,
              installerId: form.finalEstimateInstallerAssignments[corners.key]?.installerId ?? '',
              adjustedAmount: corners.amount,
            })),
            adjustedTotal: unmatchedCorners.reduce((sum, corners) => sum + corners.amount, 0),
          },
        ],
        adjustedTotal: unmatchedCorners.reduce((sum, corners) => sum + corners.amount, 0),
      },
    ];
  }, [
    finalWorkOrderComputed.rooms,
    interactiveFinalEstimateSections,
    ceilingsCornersByRoom,
    form.finalEstimateInstallerAssignments,
  ]);

  const perInstallerWorkOrders = useMemo(() => {
    return selectedInstallers
      .map((installer) => {
        const categories = finalWorkOrderCategorySections
          .map((section) => {
            const rooms = section.rooms
              .map((room) => {
                const lines = room.lines.filter((line) => line.installerId === installer.id);
                if (lines.length === 0) return null;
                return {
                  name: room.name,
                  lines,
                  adjustedTotal: lines.reduce((sum, line) => sum + line.adjustedAmount, 0),
                };
              })
              .filter(
                (
                  room
                ): room is {
                  name: string;
                  lines: Array<{
                    key: string;
                    workName: string;
                    unit: string;
                    quantity: number;
                    amount: number;
                    installerId: string;
                    adjustedAmount: number;
                  }>;
                  adjustedTotal: number;
                } => Boolean(room)
              );
            if (rooms.length === 0) return null;
            return {
              categoryName: section.categoryName,
              rooms,
              adjustedTotal: rooms.reduce((sum, room) => sum + room.adjustedTotal, 0),
            };
          })
          .filter(
            (
              section
            ): section is {
              categoryName: string;
              rooms: Array<{
                name: string;
                lines: Array<{
                  key: string;
                  workName: string;
                  unit: string;
                  quantity: number;
                  amount: number;
                  installerId: string;
                  adjustedAmount: number;
                }>;
                adjustedTotal: number;
              }>;
              adjustedTotal: number;
            } => Boolean(section)
          );
        const total = categories.reduce((sum, category) => sum + category.adjustedTotal, 0);
        const lineCount = categories.reduce(
          (sum, category) =>
            sum + category.rooms.reduce((rSum, room) => rSum + room.lines.length, 0),
          0
        );
        return {
          installer,
          categories,
          total,
          lineCount,
        };
      })
      .filter((row) => row.lineCount > 0);
  }, [selectedInstallers, finalWorkOrderCategorySections]);

  const activeInstallerWorkOrder = useMemo(() => {
    if (activeFinalWorkOrderDocId === 'common') return null;
    return (
      perInstallerWorkOrders.find((row) => row.installer.id === activeFinalWorkOrderDocId) ?? null
    );
  }, [activeFinalWorkOrderDocId, perInstallerWorkOrders]);

  useEffect(() => {
    const allowed = new Set(['common', ...perInstallerWorkOrders.map((row) => row.installer.id)]);
    if (!allowed.has(activeFinalWorkOrderDocId)) {
      setActiveFinalWorkOrderDocId('common');
    }
  }, [perInstallerWorkOrders, activeFinalWorkOrderDocId, setActiveFinalWorkOrderDocId]);

  return {
    finalEstimateSummary,
    contractDiscountPercentParsed,
    finalEstimateTotalAfterDiscount,
    finalEstimateRooms,
    interactiveFinalEstimateSections,
    unassignedInteractiveRowsCount,
    finalWorkOrderComputed,
    finalWorkOrderCategorySections,
    perInstallerWorkOrders,
    activeInstallerWorkOrder,
  };
}
