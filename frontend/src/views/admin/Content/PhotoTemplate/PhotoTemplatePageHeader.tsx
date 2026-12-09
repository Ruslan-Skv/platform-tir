'use client';

import type { ReactNode } from 'react';

import { AdminListRefreshButton } from '@/shared/ui/admin/AdminToolbarIconButton';
import cdHub from '@/views/admin/ContractDocuments/styles/contracts-list-hub.module.css';
import cdChrome from '@/views/admin/ContractDocuments/styles/editor-chrome.module.css';

import styles from './PhotoTemplatePage.module.css';
import { PhotoTemplateRulesInfoTip } from './PhotoTemplateRulesInfoTip';
import { formatTemplatesCount } from './list/photo-template-library.utils';

export interface PhotoTemplatePageHeaderProps {
  templatesCount: number;
  /** Список шаблонов загружается заново — кнопка перезагрузки крутится */
  refreshing: boolean;
  /** Кнопки текущей вкладки — справа от заголовка */
  actions?: ReactNode;
  onRefresh: () => void;
  /** Вкладки раздела — под заголовком */
  children: ReactNode;
}

/**
 * Шапка раздела «Фотошоп» — как в остальных новых разделах админки: заголовок, подсказка,
 * счётчик, кнопки справа. Под заголовком — ярлычки вкладок, ещё ниже кнопка перезагрузки списка.
 */
export function PhotoTemplatePageHeader({
  templatesCount,
  refreshing,
  actions,
  onRefresh,
  children,
}: PhotoTemplatePageHeaderProps) {
  const countLabel = formatTemplatesCount(templatesCount);
  // в узком окне кнопка переезжает из ряда действий в строку заголовка
  const refreshButton = (key: string) => (
    <AdminListRefreshButton
      key={key}
      busy={refreshing}
      disabled={refreshing}
      title="Перезагрузить список шаблонов"
      aria-label={refreshing ? 'Перезагрузка списка шаблонов' : 'Перезагрузить список шаблонов'}
      onClick={onRefresh}
    />
  );

  return (
    <div className={cdHub.editorHeader}>
      <div className={styles.headerStack}>
        <div className={cdHub.contractsListHeaderLeft}>
          <div className={cdHub.contractsHeaderTitleRow}>
            <div className={cdHub.contractsHeaderTitleCluster}>
              <div className={cdHub.contractsListHeaderTitleGroup}>
                <h1 className={cdHub.title}>Фотошоп</h1>
                <PhotoTemplateRulesInfoTip />
              </div>
              <span className={cdHub.contractsListCount} title={`В библиотеке ${countLabel}`}>
                <span className={cdHub.contractsListCountDesktop}>{countLabel}</span>
                <span className={cdHub.contractsListCountMobile}>{templatesCount}</span>
              </span>
            </div>
            <div className={cdHub.contractsHeaderIconActionsMobile}>{refreshButton('mobile')}</div>
          </div>
        </div>
        {children}
      </div>
      <div className={`${cdChrome.headerButtonsRow} ${styles.headerActions}`}>
        {actions}
        <div className={cdHub.contractsHeaderIconActionsDesktop}>{refreshButton('desktop')}</div>
      </div>
    </div>
  );
}
