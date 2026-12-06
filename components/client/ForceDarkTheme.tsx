'use client';

import { useLayoutEffect } from 'react';

/** Приложение всегда в тёмной теме; при уходе на сайт возвращаем тему, выбранную гостем. */
export default function ForceDarkTheme() {
  useLayoutEffect(() => {
    const root = document.documentElement;
    const previous = root.dataset.theme;
    root.dataset.theme = 'dark';
    // Без этого флага мобильный CSS (globals.css, data-app-hydrated) держит всё с opacity:0
    // видимым — framer-анимации приложения не шли, а шторка вспыхивала при закрытии.
    root.dataset.appHydrated = 'true';
    return () => {
      root.dataset.theme = previous === 'light' ? 'light' : 'dark';
    };
  }, []);
  return null;
}
