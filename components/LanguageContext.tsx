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

export function LanguageProvider({ children }: { children: ReactNode }) {
  const { getSetting, setSetting } = useDB();
  const [language, setLanguageState] = useState<Language>("en");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const saved = await getSetting("language");
      if (!cancelled && isLanguage(saved)) {
        setLanguageState(saved);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getSetting]);

  const setLanguage = useCallback(
    (lang: Language) => {
      setLanguageState(lang);
      void setSetting("language", lang);
    },
    [setSetting],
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
