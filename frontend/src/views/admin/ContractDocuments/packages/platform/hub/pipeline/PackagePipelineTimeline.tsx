'use client';

import { isManagerQuestionnaire1Filled } from '../../questionnaires/crmManagerQuestionnaire1';
import hubStyles from '../hubModal/PackageHubModal.module.css';
import type { PackageHubState } from '../hubModal/usePackageHub';
import type { PackageQuestionnaireHubTabId } from '../questionnaires/packageQuestionnaireHubTabs';
import { isPostWorkQuestionnaire2Filled } from '../questionnaires/packageQuestionnairesFill';
import { PackagePipelineQuestionnaireStep } from './PackagePipelineQuestionnaireStep';
import { PackagePipelineRefusalPanel } from './PackagePipelineRefusalPanel';
import { PackagePipelineStepCard } from './PackagePipelineStepCard';
import type {
  PackageContractPipelineModel,
  PackageContractPipelineStepView,
} from './packagePipeline';

export type PackagePipelineTimelineProps = {
  hub: PackageHubState;
  pipeline: PackageContractPipelineModel;
  blockPipelineActions?: boolean;
  blockPipelineReason?: string;
  onOpenPaymentsJournal?: () => void;
  onScrollToConductPayment?: () => void;
  /** Открыть «Анкеты договора» на вкладке — для напоминаний об анкетах в таймлайне. */
  onOpenQuestionnairesHub?: (tab: PackageQuestionnaireHubTabId) => void;
};

type PipelineTimelineItem =
  | { kind: 'step'; step: PackageContractPipelineStepView }
  | { kind: 'questionnaire'; tab: PackageQuestionnaireHubTabId; filled: boolean };

export function PackagePipelineTimeline({
  hub,
  pipeline,
  blockPipelineActions = false,
  blockPipelineReason,
  onOpenPaymentsJournal,
  onScrollToConductPayment,
  onOpenQuestionnairesHub,
}: PackagePipelineTimelineProps) {
  const actionsDisabled =
    blockPipelineActions ||
    hub.loading ||
    hub.savingPackageStatus ||
    hub.workStartModalBusy ||
    hub.contractCloseModalBusy ||
    hub.refusalModalBusy;

  const actionsTitle = blockPipelineReason ?? (hub.loading ? 'Загрузка…' : undefined);

  if (pipeline.isRefused) {
    return <PackagePipelineRefusalPanel hub={hub} pipeline={pipeline} />;
  }

  /*
   * Напоминания об анкетах: опросник — сразу после подписания договора,
   * оценки — сразу после закрытия. Только подсвечивают заполненность,
   * этапы конвейера и расчёт «текущего» этапа не меняют.
   */
  const showQuestionnaire1 = pipeline.packageFlowStatus === 'CONTRACT_CONCLUDED';
  const showQuestionnaire2 = pipeline.contractClosed;
  const questionnaire1Filled = isManagerQuestionnaire1Filled(hub.form.managerQuestionnaire1);
  const questionnaire2Filled = isPostWorkQuestionnaire2Filled(hub.form.postWorkQuestionnaire2);

  const items: PipelineTimelineItem[] = [];
  for (const step of pipeline.steps) {
    items.push({ kind: 'step', step });
    if (step.id === 'signed' && showQuestionnaire1) {
      items.push({ kind: 'questionnaire', tab: 'questionnaire1', filled: questionnaire1Filled });
    }
    if (step.id === 'closed' && showQuestionnaire2) {
      items.push({ kind: 'questionnaire', tab: 'questionnaire2', filled: questionnaire2Filled });
    }
  }

  return (
    <div className={hubStyles.pipelineTimeline}>
      <ol className={hubStyles.pipelineStepsList}>
        {items.map((item, index) =>
          item.kind === 'step' ? (
            <PackagePipelineStepCard
              key={item.step.id}
              step={item.step}
              isLast={index === items.length - 1}
              hub={hub}
              pipeline={pipeline}
              actionsDisabled={actionsDisabled}
              actionsTitle={actionsTitle}
              onOpenPaymentsJournal={onOpenPaymentsJournal}
              onScrollToConductPayment={onScrollToConductPayment}
            />
          ) : (
            <PackagePipelineQuestionnaireStep
              key={`questionnaire-${item.tab}`}
              kind={item.tab}
              filled={item.filled}
              isLast={index === items.length - 1}
              onOpenQuestionnaire={
                onOpenQuestionnairesHub ? () => onOpenQuestionnairesHub(item.tab) : undefined
              }
            />
          )
        )}
      </ol>
    </div>
  );
}
