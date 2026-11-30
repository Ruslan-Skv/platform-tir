'use client';

import hubStyles from '../hubModal/PackageHubModal.module.css';
import { HUB_BTN_PRIMARY, HUB_BTN_SECONDARY } from '../hubModal/packageHubModalStyles';
import { PackageQuestionnairesHubIcon } from '../questionnaires/PackageQuestionnairesHubIcon';
import type { PackageQuestionnaireHubTabId } from '../questionnaires/packageQuestionnaireHubTabs';

/** Какую анкету напоминаем заполнить: опросник после подписания, оценки после закрытия. */
export type PackagePipelineQuestionnaireStepKind = PackageQuestionnaireHubTabId;

type PackagePipelineQuestionnaireStepProps = {
  kind: PackagePipelineQuestionnaireStepKind;
  filled: boolean;
  isLast: boolean;
  /** Открыть модалку «Анкеты договора» на вкладке анкеты (хаб закрывается). */
  onOpenQuestionnaire?: () => void;
};

const STEP_TITLES: Record<PackagePipelineQuestionnaireStepKind, string> = {
  questionnaire1: 'Анкета (опросник)',
  questionnaire2: 'Анкета (оценки после работ)',
};

const STEP_PENDING_DETAILS: Record<PackagePipelineQuestionnaireStepKind, string> = {
  questionnaire1:
    'Заполните опросник по клиенту и сделке (источник обращения, причины выбора, потребности). Не блокирует работу по договору.',
  questionnaire2:
    'Заполните оценочную анкету: оценки клиента и пожелания по итогам работ. Не блокирует работу по договору.',
};

/**
 * Напоминание об анкете в таймлайне этапов: после «Подписан» — опросник,
 * после «Закрыт» — оценки. Только подсвечивает, ход работы по договору не блокирует
 * и на расчёт «текущего» этапа не влияет.
 */
export function PackagePipelineQuestionnaireStep({
  kind,
  filled,
  isLast,
  onOpenQuestionnaire,
}: PackagePipelineQuestionnaireStepProps) {
  return (
    <li
      className={`${hubStyles.pipelineStepItem} ${
        filled ? hubStyles.pipelineQuestionnaireFilled : hubStyles.pipelineQuestionnairePending
      }`}
    >
      <div className={hubStyles.pipelineStepRail}>
        <span className={hubStyles.pipelineStepMarker} aria-hidden />
        {!isLast ? <span className={hubStyles.pipelineStepConnector} aria-hidden /> : null}
      </div>
      <div className={hubStyles.pipelineStepBody}>
        <div
          className={`${hubStyles.pipelineQuestionnaireCard} ${
            filled
              ? hubStyles.pipelineQuestionnaireCardFilled
              : hubStyles.pipelineQuestionnaireCardPending
          }`}
        >
          <div className={hubStyles.pipelineStepHeader}>
            <span className={hubStyles.pipelineStepTitle}>{STEP_TITLES[kind]}</span>
            <span
              className={`${hubStyles.pipelineQuestionnaireBadge} ${
                filled
                  ? hubStyles.pipelineQuestionnaireBadgeFilled
                  : hubStyles.pipelineQuestionnaireBadgePending
              }`}
            >
              {filled ? 'Заполнена' : 'Не заполнена'}
            </span>
          </div>
          <p className={hubStyles.pipelineStepDetail}>
            {filled ? 'Анкета заполнена.' : STEP_PENDING_DETAILS[kind]}
          </p>
          {onOpenQuestionnaire ? (
            <div className={hubStyles.pipelineStepActions}>
              <button
                type="button"
                className={filled ? HUB_BTN_SECONDARY : HUB_BTN_PRIMARY}
                onClick={onOpenQuestionnaire}
              >
                <PackageQuestionnairesHubIcon size={16} />
                {filled ? 'Открыть анкету' : 'Заполнить анкету'}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}
