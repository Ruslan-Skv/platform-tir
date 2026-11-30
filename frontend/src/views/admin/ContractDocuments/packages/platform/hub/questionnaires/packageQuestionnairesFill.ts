import fillStyles from '../../../../styles/questionnaires-fill.module.css';
import {
  type PackagePostWorkQuestionnaire2Block,
  defaultPackagePostWorkQuestionnaire2Block,
  mergePackageFormData,
} from '../../form/packageForm';
import { isManagerQuestionnaire1Filled } from '../../questionnaires/crmManagerQuestionnaire1';

/**
 * Заполненность анкет договора: 'full' — заполнены обе (опросник и оценки),
 * 'partial' — только одна, null — обе пусты.
 */
export type PackageQuestionnairesFill = 'full' | 'partial' | null;

export type PackageQuestionnairesFillInfo = {
  status: PackageQuestionnairesFill;
  /** «Анкета (опросник)» — managerQuestionnaire1. */
  questionnaire1Filled: boolean;
  /** «Анкета (оценки)» — postWorkQuestionnaire2. */
  questionnaire2Filled: boolean;
};

/** Анкета оценок считается пустой, пока совпадает с дефолтным блоком. */
export function isPostWorkQuestionnaire2Filled(block: PackagePostWorkQuestionnaire2Block): boolean {
  const empty = defaultPackagePostWorkQuestionnaire2Block();
  return JSON.stringify(block) !== JSON.stringify(empty);
}

/**
 * Считает заполненность анкет договора по formData пакета (список договоров
 * получает formData из API без догрузки).
 */
export function getPackageQuestionnairesFillInfo(
  packageFormData: unknown
): PackageQuestionnairesFillInfo {
  const form = mergePackageFormData(packageFormData);
  const questionnaire1Filled = isManagerQuestionnaire1Filled(form.managerQuestionnaire1);
  const questionnaire2Filled = isPostWorkQuestionnaire2Filled(form.postWorkQuestionnaire2);
  const status: PackageQuestionnairesFill =
    questionnaire1Filled && questionnaire2Filled
      ? 'full'
      : questionnaire1Filled || questionnaire2Filled
        ? 'partial'
        : null;
  return { status, questionnaire1Filled, questionnaire2Filled };
}

/** Класс фона иконки «Анкеты»: зелёный — обе анкеты, жёлтый — одна из них. */
export function packageQuestionnairesFillClassName(
  status: PackageQuestionnairesFill
): string | undefined {
  if (status === 'full') return fillStyles.questionnairesFilledFull;
  if (status === 'partial') return fillStyles.questionnairesFilledPartial;
  return undefined;
}

/** Дополнение тултипа иконки «Анкеты» о заполненности опросника и оценок. */
export function packageQuestionnairesFillTitleSuffix(info: PackageQuestionnairesFillInfo): string {
  if (info.status === 'full') return ' — опросник и оценки заполнены';
  if (info.status === 'partial') {
    return info.questionnaire1Filled
      ? ' — опросник заполнен, оценки не заполнены'
      : ' — опросник не заполнен, оценки заполнены';
  }
  return ' — анкеты не заполнены';
}
