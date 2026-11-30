'use client';

import type { PackageHubState } from '../hubModal/usePackageHub';
import type { PackageQuestionnaireHubTabId } from '../questionnaires/packageQuestionnaireHubTabs';
import { PackagePipelineTimeline } from './PackagePipelineTimeline';

type PackagePipelineSectionProps = {
  hub: PackageHubState;
  blockPipelineActions?: boolean;
  blockPipelineReason?: string;
  onOpenPaymentsJournal?: () => void;
  onScrollToConductPayment?: () => void;
  /** Открыть «Анкеты договора» на вкладке — для напоминаний об анкетах в таймлайне. */
  onOpenQuestionnairesHub?: (tab: PackageQuestionnaireHubTabId) => void;
};

export function PackagePipelineSection({
  hub,
  blockPipelineActions = false,
  blockPipelineReason,
  onOpenPaymentsJournal,
  onScrollToConductPayment,
  onOpenQuestionnairesHub,
}: PackagePipelineSectionProps) {
  return (
    <PackagePipelineTimeline
      hub={hub}
      pipeline={hub.pipeline}
      blockPipelineActions={blockPipelineActions}
      blockPipelineReason={blockPipelineReason}
      onOpenPaymentsJournal={onOpenPaymentsJournal}
      onScrollToConductPayment={onScrollToConductPayment}
      onOpenQuestionnairesHub={onOpenQuestionnairesHub}
    />
  );
}
