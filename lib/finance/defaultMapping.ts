import { SOLD_ITEMS_ROW, TRANSFER_ROW } from './structure.ts';

/**
 * Сопоставление статей YCLIENTS со строками отчёта по умолчанию.
 * Ключ — неизменяемый ID статьи (expense.id), а не название: статьи в
 * YCLIENTS переименовывают, ID остаётся. Правила владельца из
 * data/finance-mapping.json перекрывают эти значения.
 * Анализ: операции /transactions 2025-01 — 2026-12 (см. docs/finance-reconciliation-2026-09.md).
 */
export type FinancePayment = 'cash' | 'cashless';
export type MappingStatus = 'confirmed' | 'auto' | 'ambiguous';
export type CommentRule = { contains: string; row: string };
export type ArticleRule = {
  row: string;
  basis: string;
  status: MappingStatus;
  /** Первое совпадение (без учёта регистра) переносит операцию в другую строку. */
  commentRules?: CommentRule[];
  /** Принудительный способ оплаты для статьи (иначе — по кассе). */
  payment?: FinancePayment;
};

const auto = (row: string, basis: string, extra: Partial<ArticleRule> = {}): ArticleRule => ({ row, basis, status: 'auto', ...extra });
const confirmed = (row: string, basis: string, extra: Partial<ArticleRule> = {}): ArticleRule => ({ row, basis, status: 'confirmed', ...extra });
const card = (row: string): CommentRule[] => [{ contains: 'карт', row }];

export const DEFAULT_ARTICLE_RULES: Readonly<Record<string, ArticleRule>> = {
  // Доходы: строка выручки определяется проданной услугой/товаром.
  '5': auto(SOLD_ITEMS_ROW, 'Оказание услуг — строка по ID услуги (lib/yclientsFinanceConfig.ts)'),
  '7': auto(SOLD_ITEMS_ROW, 'Продажа товаров — строка по ID товара из записи'),
  '8': auto(SOLD_ITEMS_ROW, 'Прочие доходы — строка по услугам записи, иначе нераспределено'),
  '12': auto('revenue.certificates', 'Продажа сертификатов: название и тип статьи'),
  '10': auto(TRANSFER_ROW, 'Пополнение счёта клиента — внутреннее движение, исключается (как в ежедневном отчёте)'),

  '3': { row: 'fixed.admin_salary', basis: 'Подтверждено Owner: «Зарплата персонал» = «Зарплата администратора»', status: 'confirmed' },
  '267978': { row: 'fixed.volodchenko_salary', basis: 'Подтверждено Owner: статья «Володченко» (комментарий «зп») = «Зп Володченко»', status: 'confirmed' },
  '253305': auto('fixed.stoker_salary', 'Название «Зп истопник»; сумма сентября совпадает с эталоном'),
  '253302': auto('fixed.cook_salary', 'Название «Зп повар»; сумма сентября совпадает с эталоном'),
  '253308': auto('fixed.cleaner_salary', 'Название «Зп уборщица»; сумма сентября совпадает с эталоном'),
  '251652': auto('fixed.staff_food', 'Статья «Персонал» (тип «зарплата»); сумма сентября совпадает с эталоном с «Питание персонала»'),
  '251664': auto('fixed.water', 'Название; сумма сентября совпадает с эталоном'),
  '251667': auto('fixed.water_bottles', 'Название «Вода балон»; сумма сентября совпадает с эталоном (в эталоне — безнал)'),
  '253311': auto('fixed.taxi', 'Название; сумма сентября совпадает с эталоном'),
  '257526': auto('fixed.kpp_checks', 'Название «Чеки за кпп»; сумма сентября совпадает с эталоном'),
  '333378': auto('fixed.drinks', 'Название «Напитки»; сумма сентября совпадает с эталоном (в эталоне — безнал)'),
  '256797': auto('fixed.drinks', 'Статья «КОЛА» — закупка напитков (данные окт.)'),
  '256794': auto('fixed.beer', 'Название «Пиво» (данные других месяцев)'),
  '267519': auto('fixed.products', 'Название «ЗАКУП продукты»; сумма сентября совпадает с эталоном'),
  '283890': auto('fixed.household', 'Название; сумма сентября совпадает с эталоном'),
  '267960': auto('fixed.electricity', 'Название (операции до 31.08.2026)'),
  '4': auto('fixed.taxes', 'Статья «Налоги и сборы» (операции до 07.2026)'),
  '336852': auto('fixed.firewood', 'Название «дрова»'),
  '334479': confirmed('fixed.coal', 'Подтверждено Owner: статья «Уголь» — отдельная строка «Уголь»'),
  '336855': auto('fixed.security', 'Название «охрана»'),
  '336876': auto('fixed.anatoly_salary', 'Название «зарплата Анатолий»'),
  '337227': auto('fixed.anatoly_salary', 'Название «Зп Анатолий» — объединяется со статьёй 336876'),
  '276909': auto('fixed.instagram_salary', 'Название «Зарплата инстаграм»'),
  '276906': auto('fixed.accountant_salary', 'Название «зарплата бухгалтер»'),
  '337230': auto('fixed.accountant_salary', 'Название «Зп бухгалтер» — объединяется со статьёй 276906'),
  '251646': auto('fixed.linen', 'Название «Белье»'),
  '251670': auto('fixed.pumping', 'Название «Откачка»'),
  '364570': auto('fixed.vladimir_salary', 'Статья «Зп Владимир Николаевич»'),
  '267522': auto('fixed.gasoline', 'Название «БЕНЗИН»'),

  '276738': auto('variable.statement', 'Название «По выписки операций по лицевому счету»'),
  '330939': auto('variable.construction', 'Название «Строительные работы на Н.П»'),
  '1': auto('variable.materials', 'Название; сумма сентября совпадает с эталоном (в эталоне — безнал)'),
  '255807': auto('variable.materials', 'Статья «Материалы» — объединяется с «Закупка материалов»'),
  '255810': auto('variable.repair_works', 'Название «Ремонтные работы»'),
  '255822': auto('variable.prepayment_refunds', 'Название «Возврат предоплат»'),
  '267528': auto('variable.equipment_purchase', 'Название «Закуп оборудования»'),
  '311610': confirmed('variable.equipment_purchase', 'Подтверждено Owner: «мебель» — закупка оборудования'),
  '267525': auto('variable.equipment_repair', 'Название «РЕМОНТ ОБОРУДОВАНИЯ»'),
  '2': confirmed('variable.goods_purchase', 'Подтверждено Owner: администратор иногда проводит сюда напитки — комментарий «кола»/«напит» → «Напитки»', {
    commentRules: [
      { contains: 'кола', row: 'fixed.drinks' },
      { contains: 'напит', row: 'fixed.drinks' },
    ],
  }),
  '334254': confirmed('variable.brooms_purchase', 'Подтверждено Owner: закупка веников — отдельная строка'),
  '272937': auto('variable.parmaster_salary', 'Статья «Пармастер» (тип «зарплата»)'),
  '9': auto('variable.other', 'Название «Прочие расходы»; комментарии «володченко», «реклама», «охрана» — в свои строки', {
    commentRules: [
      { contains: 'володченко', row: 'fixed.volodchenko_salary' },
      { contains: 'реклам', row: 'fixed.advertising' },
      { contains: 'охран', row: 'fixed.security' },
    ],
  }),
  '255804': auto('variable.staff_products', 'Статья «Продукты»; сумма сентября совпадает с эталоном'),
  '267513': auto('variable.parking', 'Название «парковка»'),
  '255816': auto('variable.lawyer', 'Название «Адвокат»'),

  '267963': auto('credit.alfa_loan', 'Название; комментарий со словом «карт» → кредитная карта', { commentRules: card('credit.alfa_card') }),
  '267969': auto('credit.dv_card', 'Название «кредит ДАЛЬНЕВОСТОЧНЫЙ БАНК»; комментарии «кред. карта»'),
  '267972': auto('credit.rshb_loan', 'Название; комментарий со словом «карт» → кредитная карта', { commentRules: card('credit.rshb_card') }),
  '267966': auto('credit.sber_briz_loan', 'Старая статья; «карт» в комментарии → карта. Новые операции Owner проводит по статьям с названиями строк Сбербанка', { commentRules: card('credit.sber_briz_card') }),
  '276873': auto('credit.tbank_loan', 'Название «Т-БАНК КРЕДИТ»; сумма сентября совпадает с эталоном'),
  '293814': auto('credit.tbank_anatoly_card', 'Название «Кредит Т-БАНК Анатолий»'),
};
