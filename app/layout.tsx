import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";

export const viewport: Viewport = {
  // Сообщаем браузеру, что тёмная и светлая темы у сайта свои:
  // тогда он не применяет собственное принудительное затемнение.
  colorScheme: "dark light",
  themeColor: "#080706",
};

export const metadata: Metadata = {
  title: "Баня Море | Оздоровительный комплекс на берегу моря во Владивостоке",
  description:
    "Премиальный банный комплекс на берегу Японского моря: оздоровительный комплекс, приватный отдых, морской воздух и панорамные виды.",
  keywords: [
    "баня во Владивостоке",
    "оздоровительный комплекс",
    "баня у моря",
    "Баня Море",
    "отдых у моря",
  ],
  openGraph: {
    title: "Баня Море | Оздоровительный комплекс на берегу моря",
    description:
      "Пар на дровах, морской воздух и приватный отдых во Владивостоке.",
    type: "website",
    locale: "ru_RU",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <head>
        {/* Шрифты подключаются сразу, а не после загрузки стилей. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Playfair+Display:wght@600;700&display=swap"
        />
        {/* Фотография первого экрана начинает грузиться сразу с HTML. */}
        <link
          rel="preload"
          as="image"
          href="/images/hero-mobile.avif"
          type="image/avif"
          media="(max-width: 900px)"
          fetchPriority="high"
        />
        <link
          rel="preload"
          as="image"
          href="/images/hero-main.avif"
          type="image/avif"
          media="(min-width: 901px)"
          fetchPriority="high"
        />
      </head>
      <body>
        <Script id="theme-boot" strategy="beforeInteractive">
          {`try{var theme=localStorage.getItem('banyamore-theme');document.documentElement.dataset.theme=theme==='light'&&!/^\\/app(\\/|$)/.test(location.pathname)?'light':'dark';}catch(e){document.documentElement.dataset.theme='dark';}`}
        </Script>
        <Script id="scroll-restoration" strategy="beforeInteractive">
          {`if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; window.scrollTo(0, 0);`}
        </Script>
        <Script id="yandex-metrika" strategy="afterInteractive">
          {`
            (function(m,e,t,r,i,k,a){
              m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
              m[i].l=1*new Date();
              for (var j = 0; j < document.scripts.length; j++) {
                if (document.scripts[j].src === r) { return; }
              }
              k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)
            })(window, document, 'script', 'https://mc.yandex.ru/metrika/tag.js?id=109708897', 'ym');

            ym(109708897, 'init', {
              ssr: true,
              clickmap: true,
              referrer: document.referrer,
              url: location.href,
              accurateTrackBounce: true,
              trackLinks: true
            });
          `}
        </Script>
        <noscript>
          <div>
            <img
              src="https://mc.yandex.ru/watch/109708897"
              style={{ position: "absolute", left: "-9999px" }}
              alt=""
            />
          </div>
        </noscript>
        {children}
      </body>
    </html>
  );
}
