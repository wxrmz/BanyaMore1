import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Баня Море — свободные окна, события и уведомления',
  description: 'Свободное время в банях, мероприятия, новости и акции «Баня Море». Уведомления без регистрации.',
  appleWebApp: { capable: true, title: 'Баня Море', statusBarStyle: 'black-translucent' },
  icons: { apple: '/icon-192.png' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: '#080706',
  colorScheme: 'dark',
  viewportFit: 'cover',
};

// Блоки сайта (бани, календарь) следуют теме сайта; приложение всегда в тёмной.
const FORCE_DARK = "document.documentElement.dataset.theme='dark'";

export default function ClientAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: FORCE_DARK }} />
      {children}
    </>
  );
}
