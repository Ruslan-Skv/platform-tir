import type { FurniturePackageBlock } from '../../directions/furniture/furnitureLegs';
import type { ProductAddendumSpecificationLine } from '../../families/product-like/addendum/addendumSpecification';
import type { CeilingsSpecification } from '../../families/product-like/ceilings/ceilingsSpecification';
import type { DoorsSpecificationLine } from '../../families/product-like/specification/doorsSpecification';

export type { ProductAddendumSpecificationLine, DoorsSpecificationLine };
export type { FurniturePackageBlock };

/** ЮЛ — ОГРН и КПП; ИП — ОГРНИП (КПП в форме обычно пустой). */
export type PackageExecutorKind = 'COMPANY' | 'ENTREPRENEUR';

/** Структура блока «Заказчик» в форме пакета документов. */
export interface PackageCustomerBlock {
  type: 'PERSON' | 'COMPANY' | 'ENTREPRENEUR';
  fullName: string;
  representativeFullNameNominative: string;
  representativeFullNameGenitive: string;
  organizationName: string;
  representativePositionNominative: string;
  representativePositionGenitive: string;
  inn: string;
  ogrn: string;
  address: string;
  /** Основной телефон (первый непустой из `phones`); для шаблонов `{{customer.phone}}`. */
  phone: string;
  /** Номера по порядку; пустая последняя строка допускается при вводе следующего номера. */
  phones: string[];
  email: string;
  bankDetails: string;
  passportSeriesNumber: string;
  passportIssuedBy: string;
  passportIssueDate: string;
}

/** Структура блока «Исполнитель» в форме пакета документов. */
export interface PackageExecutorBlock {
  selectedProfileTitle: string;
  executorKind: PackageExecutorKind;
  companyName: string;
  inn: string;
  kpp: string;
  ogrn: string;
  ogrnip: string;
  legalAddress: string;
  actualAddress: string;
  /** Сводная строка для договоров (из справочника или из отдельных полей). */
  bankDetails: string;
  bankName: string;
  bankBik: string;
  bankCorrAccount: string;
  bankSettlementAccount: string;
  email: string;
  /** Карточка из справочника «Менеджеры». */
  selectedSignatoryProfileTitle: string;
  /** Id пользователя CRM в пакете договора (если был задан ранее); в справочнике карточек не хранится. */
  signatoryCrmUserId: string;
  directorNameNominative: string;
  directorNameGenitive: string;
  directorName: string;
  basis: string;
  salesOffice: string;
  officePhone: string;
}

export interface PackageObjectBlock {
  objectAddress: string;
  objectFloor: string;
  objectDescription: string;
  /** Примечание менеджера: плановые сроки начала работ и другие пометки по договору. */
  managerNote: string;
}

/** Тип скидки на работы: в процентах (по умолчанию) или фиксированной суммой в рублях. */
export type PackageContractDiscountType = 'PERCENT' | 'AMOUNT';

export interface PackageContractBlock {
  number: string;
  date: string;
  totalAmount: string;
  recommendedPrepayment: string;
  totalAmountWords: string;
  prepaymentAmount: string;
  /** Та же сумма, что «Аванс / предоплата», прописью (для ПКО и т.п.). */
  prepaymentAmountWords: string;
  /** Основание платежа / перечисления (текст для подстановки в документы). */
  paymentBasis: string;
  /** Дата последней/текущей оплаты для ПКО (дд.мм.гггг). */
  prepaymentDate: string;
  /** Способ оплаты текстом (для ПКО). */
  paymentFormLabel: string;
  /** Номер счёта на оплату (для печати / шаблона). */
  invoiceNumber: string;
  /** Срок договора в рабочих днях (число строкой, напр. «60»); в шаблоне `{{contract.workPeriod}}`. */
  workPeriod: string;
  /** Суперадмин задал срок в карточке договора — не перезаписывать из «Сроки договоров». */
  workPeriodIsManual?: boolean;
  /** Тип скидки: % (discountPercent) или рубли (discountAmount). */
  discountType?: PackageContractDiscountType;
  /** Скидка в рублях (при discountType = 'AMOUNT'); % в discountPercent — производное от итога сметы. */
  discountAmount?: string;
  /**
   * Скидка на стоимость по договору, % (применяется к смете, Д/с, заказ-нарядам и сводке оплат).
   * При discountType = 'AMOUNT' — эффективный %, пересчитываемый от итога сметы.
   */
  discountPercent: string;
  /** Офис заключения (для нумерации); обычно из открытого рабочего дня. */
  officeId: string;
  /** Замерщик (код в номере договора). */
  surveyorUserId: string;
}

/** Анкета на вкладке «Анкета 1»: заполняет менеджер по телефонному разговору с клиентом. */
export interface PackageManagerQuestionnaire1Block {
  /** Уточнения к контактам / объекту со слов клиента (основные поля — вкладка «Данные»). */
  contactNotesFromCall: string;
  /** Что нужно сделать (объём, задачи). */
  orderInfo: string;
  /** Отмеченные источники трафика — id из `MANAGER_QUESTIONNAIRE1_TRAFFIC_OPTIONS`. */
  trafficSourceCheckedIds: string[];
  /** К «Рекомендация друзей/знакомых»: кто именно порекомендовал. */
  trafficSourceRecommendationWho: string;
  /** К «Уже обращался ранее»: № предыдущего договора. */
  trafficSourcePreviousContractNumber: string;
  /** К «Другое»: пояснение. */
  trafficSourceOtherText: string;
  /** Пожелания по мастеру и контролю качества. */
  masterAndQualityPreferences: string;
  /** Отмеченные причины выбора — id из `MANAGER_QUESTIONNAIRE1_WHY_CHOSEN_OPTIONS`. */
  whyChosenCheckedIds: string[];
  /** К «Посоветовали знакомые / родственники»: чьи. */
  whyChosenRelativesWho: string;
  /** К «Мастер уже работал у нас»: № договора / адрес. */
  whyChosenMasterContractOrAddress: string;
  /** К «Посоветовал менеджер»: ФИО менеджера. */
  whyChosenManagerAdvisedName: string;
  /** К «Отзыв о мастере»: какой сайт. */
  whyChosenReviewSite: string;
  /** К «Другая причина». */
  whyChosenOtherReason: string;
  /** Дополнительные услуги (кросс-продажи). */
  crossSellServices: string;
  /** Отмеченные пункты «что ещё может понадобиться» — id из списка в UI. */
  clientNeedsCheckedIds: string[];
  /** Пояснение к пункту «Другое». */
  clientNeedsOtherDetails: string;
}

/** Оценка 1–5 по анкете после работ; `null` — не выбрано. */
export type PostWorkSatisfactionRating = 1 | 2 | 3 | 4 | 5 | null;

export interface PackagePostWorkQuestionnaire2TradeRatings {
  electrical: PostWorkSatisfactionRating;
  tile: PostWorkSatisfactionRating;
  plumbing: PostWorkSatisfactionRating;
  painting: PostWorkSatisfactionRating;
  floors: PostWorkSatisfactionRating;
  stretchCeilings: PostWorkSatisfactionRating;
  windows: PostWorkSatisfactionRating;
  doors: PostWorkSatisfactionRating;
  generalConstruction: PostWorkSatisfactionRating;
}

export const POST_WORK_QUESTIONNAIRE2_TRADE_ROWS: ReadonlyArray<{
  key: keyof PackagePostWorkQuestionnaire2TradeRatings;
  label: string;
}> = [
  { key: 'electrical', label: 'Электрика' },
  { key: 'tile', label: 'Кафель' },
  { key: 'plumbing', label: 'Сантехника' },
  { key: 'painting', label: 'Малярные работы' },
  { key: 'floors', label: 'Полы' },
  { key: 'stretchCeilings', label: 'Натяжные потолки' },
  { key: 'windows', label: 'Окна' },
  { key: 'doors', label: 'Двери' },
  { key: 'generalConstruction', label: 'Общестроительные работы' },
];

/** Анкета 2 — оценки заказчика после выполнения работ по договору. */
export interface PackagePostWorkQuestionnaire2Block {
  ratingCompany: PostWorkSatisfactionRating;
  ratingManager: PostWorkSatisfactionRating;
  ratingForeman: PostWorkSatisfactionRating;
  /** «Окна»: единая оценка мастеров (п. 4). */
  ratingMasters: PostWorkSatisfactionRating;
  ratingTrades: PackagePostWorkQuestionnaire2TradeRatings;
  wishes: string;
  /** Дата заполнения (дд.мм.гггг). */
  filledDate: string;
  /** Подпись / ФИО заказчика. */
  customerSignatory: string;
}

export interface PackageEstimateBlock {
  /** ID сохранённого серверного расчёта из раздела «Расчёты». */
  selectedPresetId: string;
  /** IDs прикреплённых расчётов (для объединения нескольких смет в один договор). */
  selectedPresetIds: string[];
  /** Снимок расчёта для договора: сумма и строки по помещениям. */
  snapshot: {
    total: number;
    rooms: Array<{
      name: string;
      total: number;
      lines: Array<{
        name: string;
        unit: string;
        quantity: number;
        price: number;
        amount: number;
      }>;
    }>;
  } | null;
  /** Свободный текст комментария к выбранному расчёту. */
  notes: string;
}

export interface PackageWorkOrderBlock {
  /** Ставка налога в процентах, применяемая к каждой позиции сметы. */
  taxPercent: string;
  /** Наценка в процентах, вычитаемая из каждой позиции сметы. */
  markupPercent: string;
  /** Показывать ли стоимость по каждой строке работ. */
  showLineAmounts: boolean;
  /** Разряд для повышения стоимости после налогов/наценки: 0 / 5 / 10. */
  gradeIncreasePercent: 0 | 5 | 10;
}

export interface PackageInstallerAssignment {
  installerId: string;
}

/** Статус доп. соглашения: после «подписано/оплачено» расчёты к этому Д/с не меняются. */
export type PackageAddendumSlotStatus = 'OPEN' | 'SIGNED' | 'PAID';

/**
 * Скидка Д/с: `INHERIT` — наследуется договоровая (по умолчанию), `PERCENT`/`AMOUNT` —
 * своя, замещает договоровую для этого Д/с (сумма Д/с, заказ-наряд по Д/с, сводка оплат).
 */
export type PackageAddendumSlotDiscountType = 'INHERIT' | 'PERCENT' | 'AMOUNT';

/** Расчёты, прикреплённые к конкретному Д/с (№1…№5). */
export interface PackageAddendumSlotEstimateBlock {
  status: PackageAddendumSlotStatus;
  /** Тип скидки Д/с (по умолчанию — наследование договоровой). */
  discountType?: PackageAddendumSlotDiscountType;
  /** Эффективный % скидки Д/с (при AMOUNT — производный от итога работ Д/с). */
  discountPercent?: string;
  /** Скидка Д/с в рублях (при discountType = 'AMOUNT'). */
  discountAmount?: string;
  /** Время установки статуса SIGNED (ISO), нужно для окна отмены 24 часа. */
  signedAt: string;
  /** Время установки статуса PAID (ISO). */
  paidAt: string;
  /**
   * На сколько рабочих дней увеличивается срок договора при подписании этого Д/с.
   * Храним строкой (как и большинство полей формы) — менеджер может оставить пустым.
   */
  workPeriodIncreaseDays: string;
  selectedPresetIds: string[];
  snapshot: PackageEstimateBlock['snapshot'];
  excludedSelectedPresetIds: string[];
  excludedSnapshot: PackageEstimateBlock['snapshot'];
  notes: string;
  excludedNotes: string;
  /** Д/с по «Окна»: дополнительные изделия в спецификации. */
  specificationAddedLines: ProductAddendumSpecificationLine[];
  /** Д/с по «Окна»: исключённые / уменьшенные изделия в спецификации. */
  specificationExcludedLines: ProductAddendumSpecificationLine[];
  /** Д/с создано автоматически из правок Заявки (вкладка «Заявка», направление «Двери»). */
  supplierRequestLinked: boolean;
}

/** Выставленный счёт на оплату (без проводки в журнале до фактической оплаты). */
export interface PackageIssuedInvoice {
  id: string;
  number: string;
  /** Дата счёта (YYYY-MM-DD). */
  date: string;
  amountRub: number;
  basis: string;
  paymentType: 'PREPAYMENT' | 'ADVANCE' | 'FINAL' | 'AMENDMENT';
  addendumNumber?: number;
}

export type PackageAddendumSlotsTuple = [
  PackageAddendumSlotEstimateBlock,
  PackageAddendumSlotEstimateBlock,
  PackageAddendumSlotEstimateBlock,
  PackageAddendumSlotEstimateBlock,
  PackageAddendumSlotEstimateBlock,
];

/**
 * Версия файла спецификации товарного пакета (вкладка «Спецификация»).
 * `version` — порядковый номер загрузки (1, 2, 3…); предыдущие версии не удаляются.
 */
export interface ProductSpecificationFileVersion {
  version: number;
  /** Относительный URL файла на сервере. */
  fileUrl: string;
  /** Исходное имя файла для отображения. */
  fileName: string;
  /** Время загрузки (ISO) — пусто для версий, прикреплённых до ведения версий. */
  uploadedAt: string;
  /** Размер файла в байтах, если известен. */
  size: number | null;
}

/**
 * Дополнительный файл пакета «Окна» (вкладка «Файлы»): коммерческое предложение
 * и другие исходники в произвольных форматах. Без просмотра содержимого —
 * только скачивание; хранится и отдаётся в исходном виде.
 */
export interface PackageAdditionalFile {
  /** Относительный URL файла на сервере. */
  fileUrl: string;
  /** Исходное имя файла для отображения. */
  fileName: string;
  /** Время загрузки (ISO). */
  uploadedAt: string;
  /** Размер файла в байтах, если известен. */
  size: number | null;
}

export interface PackageFormData {
  customer: PackageCustomerBlock;
  executor: PackageExecutorBlock;
  object: PackageObjectBlock;
  contract: PackageContractBlock;
  estimate: PackageEstimateBlock;
  workOrder: PackageWorkOrderBlock;
  /** Мастера направления «Ремонт», прикрепленные к договору. */
  selectedRepairInstallerIds: string[];
  /**
   * Назначение мастера на строки из итоговой сметы.
   * Ключ: `${roomName}::${workName}::${unit}`.
   */
  finalEstimateInstallerAssignments: Record<string, PackageInstallerAssignment>;
  /**
   * Даты прикрепления мастеров к заказ-наряду договора: id мастера → «ГГГГ-ММ-ДД». На эту дату
   * заказ-наряд берёт разряд мастера из справочника — смена разряда не пересчитывает прежних назначений.
   */
  installerAttachedAt: Record<string, string>;
  /**
   * Разряд мастеров, переопределённый для этого договора: id мастера → разряд («6 разряд»).
   * Приоритетнее разряда справочника.
   */
  installerGradeOverrides: Record<string, string>;
  /**
   * Объект (группа расчётов) для сметы договора и всех Д/с: `''` — не выбран, `__ungrouped__` — вне объекта, иначе id группы.
   * При непустой смете фактически совпадает с объектом первого прикреплённого расчёта.
   */
  estimateObjectGroupKey: string;
  managerQuestionnaire1: PackageManagerQuestionnaire1Block;
  postWorkQuestionnaire2: PackagePostWorkQuestionnaire2Block;
  /** Сколько вкладок «Д/с №…» показывать в редакторе пакета (0–5). */
  addendumSlotCount: number;
  /**
   * Дата в шапке доп. соглашения (слева, под заголовком); индекс 0 = «Д/с №1», …, 4 = «Д/с №5».
   * Формат на усмотрение менеджера (часто дд.мм.гггг).
   */
  addendumDocumentDates: [string, string, string, string, string];
  /** По одному слоту на «Д/с №1»…«Д/с №5»: расчёты и статус подписания. */
  addendumSlots: PackageAddendumSlotsTuple;
  /** Время установки статуса «Договор подписан» (ISO), окно отмены — 24 часа. */
  contractConcludedAt: string;
  /**
   * Осн. смета и суммы договора зафиксированы (договор подписан): при загрузке пакета не
   * пересобираются из расчётов. Ставит сервер при подписании; у подписанных до появления
   * фиксации — редактор при первом открытии, если пересчёт ничего не меняет.
   */
  estimateFrozenAt?: string;
  /** Текст причины отказа (при статусе пакета REFUSED). */
  contractRefusalReason: string;
  /** Время фиксации отказа (ISO). */
  contractRefusedAt: string;
  /** Время установки статуса «Договор оплачен» (ISO). */
  contractPaidAt: string;
  /**
   * Дата начала работ по подписанному акту начала работ (формат YYYY-MM-DD), вместе с фото акта —
   * для отображения этапа «В работе» в списке договоров.
   */
  repairWorkStartActSignedAt: string;
  /** URL фото акта начала работ (относительный путь после загрузки на сервер). */
  repairWorkStartActPhotoUrl: string;
  /**
   * Дата подписания акта сдачи-приёмки (YYYY-MM-DD) и фото акта — этап «Закрыт» в списке договоров.
   */
  repairContractCloseActSignedAt: string;
  /** URL фото акта сдачи-приёмки. */
  repairContractCloseActPhotoUrl: string;
  /**
   * Фото результатов замера (вкладка «Замер») — относительные URL после загрузки на сервер.
   * Порядок = порядок прикрепления; максимум 5 шт.
   */
  measurementPhotoUrls: string[];
  /**
   * Картинки с чертежами (вкладка «Чертежи», направление «Потолки») — относительные URL.
   * Порядок = порядок прикрепления; максимум 10 шт.
   */
  drawingPhotoUrls: string[];
  /**
   * Скрины чеков об оплате от клиентов (QR/банковский перевод) — относительные URL.
   * Порядок = порядок прикрепления; максимум 12 шт.
   */
  paymentProofPhotoUrls: string[];
  /**
   * Ручная связь пакета с замером (вкладка «Замер»), id из CRM → Замерам.
   * Дублирует автоматическую цепочку «расчёт из замера», когда расчёт создан иначе.
   */
  linkedMeasurementId: string;
  /** Стоимость спецификации товарного пакета (Окна, Двери, …), ввод менеджера. */
  productSpecificationAmount: string;
  /** Файл спецификации (эскиз, расчёт из внешней программы) — относительный URL на сервере. */
  productSpecificationFileUrl: string;
  /** Исходное имя прикреплённого файла для отображения. */
  productSpecificationFileName: string;
  /**
   * Версии файла спецификации товарного пакета (вкладка «Спецификация») — изменения после
   * подписания договора. Номер = порядковый номер загрузки; максимум 5 версий.
   * `productSpecificationFileUrl`/`productSpecificationFileName` всегда указывают на последнюю.
   */
  productSpecificationVersions: ProductSpecificationFileVersion[];
  /**
   * Дополнительные файлы пакета «Окна» (вкладка «Файлы»): КП и другие исходники
   * в произвольных форматах. Порядок = порядок прикрепления; максимум 20 шт.
   */
  windowsAdditionalFiles: PackageAdditionalFile[];
  /** Позиции спецификации дверей (направление «Двери»). */
  doorsSpecificationLines: DoorsSpecificationLine[];
  /**
   * Правки Заявки поставщику ведущим специалистом (вкладка «Заявка», направление «Двери»):
   * `null` — заявку ещё не редактировали, она формируется из `doorsSpecificationLines`;
   * после первого «Сохранить» — самостоятельный перечень (Спецификация не меняется).
   */
  doorsSupplierRequestLines: DoorsSpecificationLine[] | null;
  /** Скидка на спецификацию дверей, % (только направление «Двери»). */
  doorsSpecificationDiscountPercent: string;
  /** Спецификация натяжных потолков (карточки потолков объекта). */
  ceilingsSpecification: CeilingsSpecification;
  /**
   * Пакет «Мебель»: до трёх договоров (изготовление / монтаж / техника) с отдельными исполнителями.
   * `contract` / `executor` шапки синхронизируются с ногой «Изготовление» для списков и шаблонов.
   */
  furniture: FurniturePackageBlock;
  /**
   * Номер договора на момент создания копии пакета (из поля «Номер договора»).
   * Пока совпадает с `contract.number`, к отображаемому номеру добавляется слово «копия».
   */
  _repairCopyContractNumberBaseline?: string;
  /** Журнал выставленных счетов на оплату по этому договору. */
  issuedInvoices: PackageIssuedInvoice[];
}
