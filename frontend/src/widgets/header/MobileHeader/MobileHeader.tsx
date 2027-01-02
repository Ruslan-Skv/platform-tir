'use client';

import {
  ArrowLeftIcon,
  MagnifyingGlassIcon,
  MoonIcon,
  PhoneIcon,
  SunIcon,
  UserIcon,
} from '@heroicons/react/24/outline';

import React, { useCallback, useEffect, useRef, useState } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { useUserAuth } from '@/features/auth/context/UserAuthContext';
import { useAnySalonOpen } from '@/features/contacts/useAnySalonOpen';
import { useFormContext } from '@/features/forms';
import { useTheme } from '@/features/theme';
import {
  MOBILE_PILL_SCROLL_HYSTERESIS,
  MOBILE_PILL_SCROLL_THRESHOLD,
} from '@/shared/constants/mobile-nav';
import { getAvatarUrl, getInitials } from '@/shared/lib/avatar';
import {
  useCompanyContacts,
  useSitePublicConfig,
} from '@/shared/lib/contexts/SitePublicConfigContext';
import { renderMobileNavSystemIcon } from '@/shared/lib/navigationIcon';
import { Logo } from '@/shared/ui/Logo';
import { useMobileNavPopupDismiss } from '@/widgets/mobile-menu';

import headerStyles from '../Header/Header.module.css';
import { LocationLabel } from '../HeaderLocation';
import { MobileMoreButton } from '../MobileMoreButton';
import { type CatalogHeaderSearchState } from '../useCatalogHeaderSearch';
import { useHeaderScrolled } from '../useHeaderScrolled';
import styles from './MobileHeader.module.css';

export interface MobileHeaderProps {
  /** Одно состояние поиска на весь header; null — плейсхолдер до Suspense */
  catalogSearch: CatalogHeaderSearchState | null;
}

/**
 * Мобильная шапка (≤768px) — общая для вариантов шапки (Header, StickyHeader).
 * Как она выглядит, задаёт настройка админки — вариант отображения меню на телефоне:
 * classic — как раньше; floating — при прокрутке шапка превращается в «пилюлю».
 */
export function MobileHeader({ catalogSearch }: MobileHeaderProps) {
  const { mobileViewVariant } = useSitePublicConfig();

  return mobileViewVariant === 'floating' ? (
    <FloatingMobileHeader catalogSearch={catalogSearch} />
  ) : (
    <ClassicMobileHeader catalogSearch={catalogSearch} />
  );
}

/**
 * Классическая мобильная шапка: ряд логотипа с иконками, под ним «локация + телефон»
 * и ряд «Назад» с поиском.
 */
function ClassicMobileHeader({ catalogSearch }: MobileHeaderProps) {
  return (
    <div className={headerStyles.mobileHeader}>
      <div className={headerStyles.mobileHeaderRow}>
        <Logo hoverSphere />
        <MobileHeaderIcons />
      </div>
      <LocationRow />
      <div className={headerStyles.mobileSearchRow}>
        <BackButton />
        <RowCatalogSearch catalogSearch={catalogSearch} />
      </div>
    </div>
  );
}

/**
 * Мобильная шапка с «пилюлей»: в начале страницы — как классическая (ряд логотипа с иконками,
 * под ним «локация + телефон», затем «Назад» с поиском), при прокрутке оба нижних ряда
 * сворачиваются и остаётся плавающая «стеклянная» пилюля с логотипом и иконками — телефон
 * в ней снова иконкой, — а под ней кнопки-иконки «Назад» и «Поиск» (PillWidgets).
 * «Записаться на замер» висит под «Назад» всегда.
 */
function FloatingMobileHeader({ catalogSearch }: MobileHeaderProps) {
  const scrolled = useHeaderScrolled(MOBILE_PILL_SCROLL_THRESHOLD, MOBILE_PILL_SCROLL_HYSTERESIS);

  return (
    <div className={scrolled ? `${styles.pill} ${styles.pillScrolled}` : styles.pill}>
      <div className={`${headerStyles.mobileHeaderRow} ${styles.pillRow}`}>
        <Logo hoverSphere />
        <MobileHeaderIcons iconClassName={styles.pillIcon} showPhone={scrolled} />
      </div>

      {/* Ряд остаётся в DOM, пока сворачивается: иконка телефона уже в ряду логотипа */}
      <LocationRow hidden={scrolled} />

      {/* Ряд остаётся в DOM, пока сворачивается; список подсказок при прокрутке рисует
       * кнопка-поиск — иначе один id списка оказался бы в документе дважды */}
      <div className={styles.searchRow} aria-hidden={scrolled}>
        <BackButton />
        <RowCatalogSearch catalogSearch={catalogSearch} withSuggestions={!scrolled} />
      </div>

      {scrolled && <PillWidgets catalogSearch={catalogSearch} />}

      {/* Кнопка замера — всегда на виду: в начале страницы под «Назад» из ряда поиска,
       * после прокрутки — под кнопкой-иконкой «Назад» */}
      <div className={styles.measurement}>
        <MeasurementWidget />
      </div>
    </div>
  );
}

/**
 * Ряд «локация + телефон» под рядом логотипа — пока шапка сплошная (в «пилюле» телефон
 * показывается иконкой в ряду логотипа). Номер целиком и ссылкой — телефон можно набрать.
 */
function LocationRow({ hidden = false }: { hidden?: boolean }) {
  // Пока открыт хотя бы один салон, кружок метки локации зелёный — как в кнопке локации
  const anySalonOpen = useAnySalonOpen();
  const { phone, phoneHref } = useCompanyContacts();

  return (
    <div className={styles.locationRow} aria-hidden={hidden || undefined}>
      <LocationLabel
        className={styles.location}
        iconClassName={styles.locationIcon}
        anySalonOpen={anySalonOpen}
      />
      {phone ? (
        <a href={phoneHref} className={styles.phone}>
          <PhoneIcon className={styles.phoneIcon} aria-hidden />
          {phone}
        </a>
      ) : null}
    </div>
  );
}

/**
 * Иконки ряда логотипа: телефон (только в «пилюле» — showPhone), тема, личный кабинет
 * и бургер «Прочее» (если он в шапке).
 */
function MobileHeaderIcons({
  iconClassName,
  showPhone = false,
}: {
  iconClassName?: string;
  /** true — показать иконку телефона: шапка-«пилюля», ряда с номером под логотипом нет */
  showPhone?: boolean;
}) {
  const { isAuthenticated, user } = useUserAuth();
  const { isDarkTheme, toggleTheme } = useTheme();
  const [avatarLoadError, setAvatarLoadError] = useState(false);
  // Иконка телефона набирает номер компании из профиля; номера нет — иконки нет
  const { phoneHref } = useCompanyContacts();

  useEffect(() => {
    setAvatarLoadError(false);
  }, [user?.avatar]);

  const iconClass = iconClassName
    ? `${headerStyles.mobileHeaderIcon} ${iconClassName}`
    : headerStyles.mobileHeaderIcon;

  return (
    <>
      {showPhone && phoneHref && (
        <a href={phoneHref} className={`${iconClass} ${styles.pillPhone}`} aria-label="Позвонить">
          <PhoneIcon className={headerStyles.mobileHeaderIconSvg} />
        </a>
      )}
      <button
        type="button"
        className={iconClass}
        onClick={toggleTheme}
        aria-label={isDarkTheme ? 'Включить светлую тему' : 'Включить тёмную тему'}
      >
        {isDarkTheme ? (
          <SunIcon className={headerStyles.mobileHeaderIconSvg} />
        ) : (
          <MoonIcon className={headerStyles.mobileHeaderIconSvg} />
        )}
      </button>
      <Link
        href={isAuthenticated ? '/profile' : '/login'}
        className={iconClass}
        aria-label="Личный кабинет"
      >
        {isAuthenticated && user ? (
          user.avatar && !avatarLoadError ? (
            <img
              src={getAvatarUrl(user.avatar) ?? ''}
              alt=""
              className={headerStyles.mobileHeaderProfileAvatar}
              onError={() => setAvatarLoadError(true)}
            />
          ) : (
            <span className={headerStyles.mobileHeaderProfileInitials}>
              {getInitials(user.firstName, user.lastName, user.email)}
            </span>
          )
        ) : (
          <UserIcon className={headerStyles.mobileHeaderIconSvg} />
        )}
      </Link>
      {/* Бургер — только во втором варианте мобильного меню («Прочее» в шапке) */}
      <MobileMoreButton />
    </>
  );
}

/** Кнопка «Назад» — плитка слева от поля поиска в ряду шапки. */
function BackButton() {
  const router = useRouter();

  return (
    <button
      type="button"
      className={headerStyles.mobileBackButton}
      onClick={() => router.back()}
      aria-label="Назад"
    >
      <ArrowLeftIcon className={headerStyles.mobileBackIcon} />
    </button>
  );
}

/** Плейсхолдер поля поиска, пока состояние поиска ещё не готово (Suspense). */
function MobileSearchPlaceholder() {
  return (
    <div className={headerStyles.mobileSearchShell} aria-hidden>
      <div className={headerStyles.mobileSearchForm}>
        <input
          type="search"
          className={headerStyles.mobileSearchInput}
          placeholder="Поиск..."
          disabled
          readOnly
        />
        <span className={headerStyles.mobileSearchSubmit}>
          <MagnifyingGlassIcon className={headerStyles.mobileSearchIcon} />
        </span>
      </div>
    </div>
  );
}

/** Поле «Поиск» ряда шапки с кнопкой-лупой справа. */
function RowCatalogSearch({
  catalogSearch,
  withSuggestions = true,
}: MobileHeaderProps & {
  /** false — без выпадающего списка: его рисует другое поле того же поиска */
  withSuggestions?: boolean;
}) {
  if (!catalogSearch) return <MobileSearchPlaceholder />;

  const {
    searchQuery,
    listId,
    handleSearchSubmit,
    handleInputBlur,
    handleInputFocus,
    handleInputChange,
    handleInputKeyDown,
    showDropdown,
    showEmpty,
  } = catalogSearch;

  return (
    <div className={headerStyles.mobileSearchShell}>
      <form className={headerStyles.mobileSearchForm} onSubmit={handleSearchSubmit} role="search">
        <input
          type="search"
          className={headerStyles.mobileSearchInput}
          placeholder="Поиск..."
          aria-label="Поиск"
          aria-expanded={showDropdown || showEmpty}
          aria-controls={listId}
          aria-autocomplete="list"
          autoComplete="off"
          value={searchQuery}
          onChange={handleInputChange}
          onBlur={handleInputBlur}
          onFocus={handleInputFocus}
          onKeyDown={handleInputKeyDown}
        />
        <button type="submit" className={headerStyles.mobileSearchSubmit} aria-label="Искать">
          <MagnifyingGlassIcon className={headerStyles.mobileSearchIcon} />
        </button>
      </form>

      {withSuggestions && (showDropdown || showEmpty) && (
        <MobileSearchSuggestions catalogSearch={catalogSearch} />
      )}
    </div>
  );
}

/** Выпадающий список подсказок поиска; позиционируется от корневого элемента своего поля. */
function MobileSearchSuggestions({ catalogSearch }: { catalogSearch: CatalogHeaderSearchState }) {
  const {
    suggestions,
    loadingSug,
    highlight,
    listId,
    setHighlight,
    cancelBlurClose,
    pickSuggestion,
  } = catalogSearch;

  return (
    <ul
      id={listId}
      className={headerStyles.mobileSuggestionsList}
      role="listbox"
      aria-label="Подсказки товаров"
      onMouseDown={cancelBlurClose}
    >
      {loadingSug && (
        <li className={headerStyles.mobileSuggestionsLoading} role="presentation">
          Поиск…
        </li>
      )}
      {!loadingSug &&
        suggestions.map((s, index) => (
          <li key={s.id} role="presentation">
            <button
              type="button"
              role="option"
              aria-selected={highlight === index}
              className={headerStyles.mobileSuggestionItem}
              data-active={highlight === index ? 'true' : 'false'}
              onMouseDown={(e) => {
                e.preventDefault();
                cancelBlurClose();
              }}
              onClick={() => pickSuggestion(s)}
              onMouseEnter={() => setHighlight(index)}
            >
              {s.imageUrl ? (
                <img
                  className={headerStyles.mobileSuggestionThumb}
                  src={s.imageUrl}
                  alt=""
                  width={40}
                  height={40}
                />
              ) : (
                <span className={headerStyles.mobileSuggestionThumb} aria-hidden />
              )}
              <span className={headerStyles.mobileSuggestionText}>
                <span className={headerStyles.mobileSuggestionName}>{s.name}</span>
                {s.sku ? (
                  <span className={headerStyles.mobileSuggestionMeta}>Арт. {s.sku}</span>
                ) : null}
              </span>
            </button>
          </li>
        ))}
      {!loadingSug && suggestions.length === 0 && (
        <li className={headerStyles.mobileSuggestionsLoading} role="presentation">
          Ничего не найдено
        </li>
      )}
    </ul>
  );
}

/**
 * Кнопки-иконки под «пилюлей» — показываются, пока страница прокручена: «Назад» слева
 * (вместо кнопки из ряда поиска) и «Поиск» справа. Развёрнутый поиск растёт только
 * в свободном месте между ними — кнопки остаются на виду.
 */
function PillWidgets({ catalogSearch }: MobileHeaderProps) {
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <div className={styles.widgets}>
      <BackWidget />
      <FloatingSearch
        catalogSearch={catalogSearch}
        open={searchOpen}
        onOpenChange={setSearchOpen}
      />
    </div>
  );
}

/** «Назад»: кнопка-иконка под «пилюлей» — на месте плитки из свёрнутого ряда поиска. */
function BackWidget() {
  const router = useRouter();

  return (
    <button
      type="button"
      className={`${styles.widget} ${styles.widgetBack}`}
      onClick={() => router.back()}
      aria-label="Назад"
    >
      <ArrowLeftIcon className={styles.widgetIcon} />
    </button>
  );
}

/** «Записаться на замер»: открывает форму замера; значок — как у кнопки замера в меню. */
function MeasurementWidget() {
  const { measurementModal } = useFormContext();

  return (
    <button
      type="button"
      className={`${styles.widget} ${styles.widgetMeasurement}`}
      onClick={measurementModal.open}
      aria-label="Записаться на замер"
    >
      {renderMobileNavSystemIcon('measurement', styles.widgetIcon)}
    </button>
  );
}

/**
 * «Поиск» под «пилюлей»: свёрнут — кнопка-иконка (то же поле, сжатое до квадрата с лупой);
 * по нажатию разворачивается в поле между «Назад» и правым краем — лупа остаётся на месте
 * и становится кнопкой «Искать». Сворачивается по клику или касанию вне поля, по Escape и
 * при смене страницы. Состояние поиска общее с полем в шапке — запрос не теряется.
 */
function FloatingSearch({
  catalogSearch,
  open,
  onOpenChange,
}: MobileHeaderProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const rootRef = useRef<HTMLFormElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  useMobileNavPopupDismiss(open, rootRef, rootRef, close);

  // Фокус — только у развёрнутого поля: свёрнутая кнопка не должна оставлять открытой клавиатуру
  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    } else if (document.activeElement === inputRef.current) {
      inputRef.current?.blur();
    }
  }, [open]);

  if (!catalogSearch) {
    return (
      <div className={styles.floatingSearch} aria-hidden>
        <button type="button" className={styles.floatingSubmit} disabled>
          <MagnifyingGlassIcon className={styles.widgetIcon} />
        </button>
      </div>
    );
  }

  const {
    searchQuery,
    listId,
    handleSearchSubmit,
    handleInputBlur,
    handleInputFocus,
    handleInputChange,
    handleInputKeyDown,
    showDropdown,
    showEmpty,
  } = catalogSearch;

  /** Свёрнутая кнопка разворачивает поле; в развёрнутом — отправляет поиск. */
  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (open) {
      handleSearchSubmit(e);
      return;
    }
    e.preventDefault();
    onOpenChange(true);
  };

  return (
    <form
      ref={rootRef}
      role="search"
      className={
        open ? `${styles.floatingSearch} ${styles.floatingSearchOpen}` : styles.floatingSearch
      }
      onSubmit={handleSubmit}
    >
      <input
        ref={inputRef}
        type="search"
        className={styles.floatingInput}
        placeholder="Поиск..."
        aria-label="Поиск"
        aria-hidden={!open}
        tabIndex={open ? 0 : -1}
        aria-expanded={open && (showDropdown || showEmpty)}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        value={searchQuery}
        onChange={handleInputChange}
        onBlur={handleInputBlur}
        onFocus={handleInputFocus}
        onKeyDown={handleInputKeyDown}
      />
      <button
        type="submit"
        className={styles.floatingSubmit}
        aria-label={open ? 'Искать' : 'Поиск'}
        aria-expanded={open}
      >
        <MagnifyingGlassIcon className={styles.widgetIcon} />
      </button>

      {open && (showDropdown || showEmpty) && (
        <MobileSearchSuggestions catalogSearch={catalogSearch} />
      )}
    </form>
  );
}
