import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

const resources = {
  ru: {
    translation: {
      dashboard: 'Дашборд', orders: 'Заказы', kanban: 'Kanban', customers: 'Клиенты',
      vehicles: 'Автомобили', mechanics: 'Мастера', logout: 'Выйти', login: 'Вход',
      email: 'Email', password: 'Пароль', newOrder: 'Новый заказ', search: 'Поиск',
      ordersToday: 'Заказы сегодня', revenueToday: 'Выручка сегодня', activeOrders: 'Активных заказов',
      totalCustomers: 'Клиентов в базе', averageTicket: 'Средний чек', all: 'Все',
      save: 'Сохранить', cancel: 'Отмена', actions: 'Действия', status: 'Статус',
      schedule: 'Расписание', loyalty: 'Лояльность', warehouse: 'Склад', finance: 'Финансы',
      reports: 'Отчёты', settings: 'Настройки', operations: 'Операц. контроль', branches: 'Филиалы',
      analytics: 'Аналитика', ai: 'AI Механик', digital_twin: 'Digital Twin', voice: 'Голосовой ассистент',
      marketing: 'Маркетинг', qr: 'QR Система', client_portal: 'Кабинет клиента', bi: 'BI Конструктор',
      nav_core: 'Основное', nav_operations: 'Операции', nav_crm: 'CRM', nav_staff: 'Персонал',
      nav_inventory: 'Склад', nav_finance: 'Финансы', nav_ai: 'AI и инструменты', nav_sales: 'Продажи',
      nav_management: 'Управление'
    }
  },
  tj: {
    translation: {
      dashboard: 'Дашборд', orders: 'Фармоишҳо', kanban: 'Kanban', customers: 'Мизоҳон',
      vehicles: 'Мошинҳо', mechanics: 'Усторо', logout: 'Баромадан', login: 'Воридшавӣ',
      email: 'Email', password: 'Парол', newOrder: 'Фармоиши нав', search: 'Ҷустуҷӯ',
      ordersToday: 'Фармоишҳои имрӯз', revenueToday: 'Даромади имрӯз', activeOrders: 'Фармоишҳои фаъол',
      totalCustomers: 'Мизоҳон дар база', averageTicket: 'Чеки миёна', all: 'Ҳама',
      save: 'Нигоҳ доштан', cancel: 'Бекор кардан', actions: 'Амалҳо', status: 'Вазъият',
      schedule: 'Ҷадвал', loyalty: 'Содиқӣ', warehouse: 'Анбор', finance: 'Молия',
      reports: 'Ҳисоботҳо', settings: 'Танзимот', operations: 'Назорати амалиётӣ', branches: 'Филиалҳо',
      analytics: 'Таҳлил', ai: 'AI Механик', digital_twin: 'Digital Twin', voice: 'Ёрдамчии овозӣ',
      marketing: 'Маркетинг', qr: 'Системаи QR', client_portal: 'Кабинети мизоҷ', bi: 'Конструктори BI',
      nav_core: 'Асосӣ', nav_operations: 'Амалиётҳо', nav_crm: 'CRM', nav_staff: 'Кормандон',
      nav_inventory: 'Анбор', nav_finance: 'Молия', nav_ai: 'AI ва асбобҳо', nav_sales: 'Фурӯш',
      nav_management: 'Идоракунӣ'
    }
  }
};

i18n.use(initReactI18next).init({
  resources,
  lng: localStorage.getItem('am_lang') || 'ru',
  fallbackLng: 'ru',
  interpolation: { escapeValue: false }
});

export default i18n;
