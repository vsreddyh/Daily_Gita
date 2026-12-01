import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useDB, type Language } from "./SQLite";
import { resyncNotifications } from "./notifications";
import { pushVerseToWidget } from "./widget";

interface LanguageContextValue {
  language: Language;
  setLanguage: (lang: Language) => void;
}

const LanguageContext = createContext<LanguageContextValue>({
  language: "en",
  setLanguage: () => {},
});

function isLanguage(value: string | null): value is Language {
  return value === "en" || value === "hi" || value === "te";
}

export function LanguageProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const { getSetting, setSetting, getVerseForDate } = useDB();
  const [language, setLanguageState] = useState<Language>("en");

  useEffect(() => {
    let cancelled = false;
    void (async (): Promise<void> => {
      const saved = await getSetting("language");
      if (!cancelled && isLanguage(saved)) {
        setLanguageState(saved);
      }
    })();
    return (): void => {
      cancelled = true;
    };
  }, [getSetting]);

  const setLanguage = useCallback(
    (lang: Language): void => {
      setLanguageState(lang);
      void (async (): Promise<void> => {
        await setSetting("language", lang);
        // A voice picked for the old language would be wrong for the new
        // one (e.g. an EN voice reading Hindi), so reset to the default.
        // Settings re-lists voices for the new language on open.
        await setSetting("tts_voice", "");
        // Notification bodies are rendered in the saved language, so rebuild
        // the schedule whenever the user switches.
        await resyncNotifications({ getSetting, setSetting, getVerseForDate });
        // Widget caches its text — push today's verse immediately so it
        // switches scripts at once instead of waiting for next refresh.
        const today = await getVerseForDate(new Date());
        if (today) {
          await pushVerseToWidget(today, lang);
        }
      })();
    },
    [getSetting, setSetting, getVerseForDate],
  );

  const value = useMemo(() => ({ language, setLanguage }), [language, setLanguage]);
  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
