/**
 * Структура финансового отчёта Owner: блоки и строки в порядке эталонной
 * таблицы ТЗ. Ключи строк стабильны — на них ссылаются правила сопоставления,
 * поэтому переименование строки не ломает сохранённые настройки.
 */
export type FinanceBlockId = 'revenue' | 'fixed' | 'variable' | 'credit';
export type FinanceRowDef = { key: string; title: string; block: FinanceBlockId; custom?: boolean };

export const FINANCE_BLOCKS: ReadonlyArray<{ id: FinanceBlockId; title: string }> = [
  { id: 'revenue', title: 'Выручка' },
  { id: 'fixed', title: 'Постоянные расходы' },
  { id: 'variable', title: 'Переменные расходы' },
  { id: 'credit', title: 'Кредиты' },
];

const rows = (block: FinanceBlockId, list: Array<[string, string]>): FinanceRowDef[] =>
  list.map(([key, title]) => ({ key: `${block}.${key}`, title, block }));

export const DEFAULT_FINANCE_ROWS: ReadonlyArray<FinanceRowDef> = [
  ...rows('revenue', [
    ['big_bath', 'ББ'],
    ['small_bath', 'МБ'],
    ['big_bath_2', 'ББ2'],
    ['parmaster', 'Пармастер'],
    ['extension', 'Продление'],
    ['extra_place', 'Доп. место'],
    ['kitchen', 'Кухня'],
    ['drinks', 'Напитки'],
    ['beer', 'Пиво'],
    ['snacks', 'Снеки'],
    ['additional_service', 'Доп. услуги'],
    ['goods', 'Товары'],
    ['certificates', 'Сертификаты'],
    ['brooms', 'Веники'],
  ]),
  ...rows('fixed', [
    ['electricity', 'Электроэнергия'],
    ['taxes', 'Налоги'],
    ['firewood', 'Дрова'],
    ['coal', 'Уголь'],
    ['security', 'Охрана'],
    ['beer', 'Пиво'],
    ['drinks', 'Напитки'],
    ['products', 'Закупка продуктов'],
    ['household', 'Закупка хоз. принадлежностей'],
    ['admin_salary', 'Зарплата администратора'],
    ['stoker_salary', 'Зарплата истопников'],
    ['cook_salary', 'Зарплата повара'],
    ['cleaner_salary', 'Зарплата уборщиц'],
    ['anatoly_salary', 'Зарплата Анатолий'],
    ['instagram_salary', 'Зарплата Instagram'],
    ['accountant_salary', 'Зарплата бухгалтера'],
    ['volodchenko_salary', 'Зп Володченко'],
    ['staff_food', 'Питание персонала'],
    ['water', 'Вода'],
    ['water_bottles', 'Вода (баллоны)'],
    ['linen', 'Бельё'],
    ['pumping', 'Откачка'],
    ['taxi', 'Такси'],
    ['kpp_checks', 'Чеки за КПП'],
    ['advertising', 'Реклама'],
    ['gasoline', 'Бензин'],
    ['vladimir_salary', 'Зп Владимир Николаевич'],
  ]),
  ...rows('variable', [
    ['statement', 'По выписке из лицевого счёта пер.'],
    ['construction', 'Строительные работы по Н.У.'],
    ['materials', 'Закупка материалов'],
    ['repair_works', 'Ремонтные работы'],
    ['prepayment_refunds', 'Возврат предоплат'],
    ['equipment_purchase', 'Закупка оборудования'],
    ['equipment_repair', 'Ремонт оборудования'],
    ['goods_purchase', 'Закупка товаров'],
    ['brooms_purchase', 'Закупка веников'],
    ['parmaster_salary', 'Зарплата пармастера'],
    ['other', 'Прочие расходы'],
    ['staff_products', 'Продукты, купленные персоналом'],
    ['parking', 'Парковка'],
    ['lawyer', 'Адвокат'],
  ]),
  ...rows('credit', [
    ['alfa_loan', 'Кредит Альфа-Банк'],
    ['alfa_card', 'Кредитная карта Альфа-Банк'],
    ['dv_card', 'Кредитная карта ДВ Банк'],
    ['rshb_loan', 'Кредит Россельхозбанк'],
    ['rshb_card', 'Кредитная карта Россельхозбанк'],
    ['sber_briz_card', 'Кредитная карта Сбербанк ООО «БРИЗ»'],
    ['sber_card', 'Кредитная карта Сбербанк'],
    ['sber_briz_loan', 'Кредит Сбербанк ООО «БРИЗ»'],
    ['sber_loan', 'Кредит Сбербанк'],
    ['tbank_loan', 'Кредит Т-Банк'],
    ['tbank_anatoly_card', 'Кредитная карта Т-Банк Анатолий'],
  ]),
];

/** Служебные назначения статьи вместо строки отчёта. */
export const SOLD_ITEMS_ROW = '@sold_items';
export const TRANSFER_ROW = '@transfer';
