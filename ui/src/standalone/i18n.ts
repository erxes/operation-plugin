import { createInstance } from 'i18next';
import { LANGUAGES } from 'erxes-ui';
import { initReactI18next } from 'react-i18next';

/**
 * Web shares its i18next with the remote; standalone Operation brings its
 * own. Strings carry their English defaults, so it loads no locale files;
 * the browser's language picks how dates and numbers read.
 */
export const i18n = createInstance();

const language =
  LANGUAGES.find(({ code }) => navigator.language.toLowerCase().startsWith(code))?.code ?? 'en';

void i18n.use(initReactI18next).init({
  lng: language,
  fallbackLng: 'en',
  ns: ['operation'],
  defaultNS: 'operation',
  resources: {},
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

document.documentElement.lang = language;
