import { useSQLiteContext } from "expo-sqlite";

export type Language = "en" | "hi" | "te";

export interface Verse {
  chapter: number;
  verse: number;
  label: string;
  engDef: string;
  engDict: Record<string, string>;
  engShloka: string;
  sanskritShloka: string;
  hindiDef: string;
  hindiShloka: string;
  teluguDef: string;
  teluguShloka: string;
}

export interface VerseRef {
  chapter: number;
  verse: number;
}

export interface HistoryEntry {
  id: number;
  date: string;
  time: string;
  chapter: number;
  verse: number;
}

interface VerseRow {
  sno: string;
  chapter_verse: string;
  chapter: string;
  verse: string;
  eng_def: string;
  eng_dict: string;
  eng_shloka: string;
  sanskrit_shloka: string;
  hindi_def: string;
  hindi_shloka: string;
  telugu_def: string;
  telugu_shloka: string;
  next: string;
  prev: string;
}

function toVerse(row: VerseRow): Verse {
  let engDict: Record<string, string> = {};
  try {
    const parsed: unknown = JSON.parse(row.eng_dict ?? "{}");
    if (parsed && typeof parsed === "object") {
      engDict = parsed as Record<string, string>;
    }
  } catch {
    engDict = {};
  }
  return {
    chapter: Number(row.chapter),
    verse: Number(row.verse),
    label: row.chapter_verse,
    engDef: row.eng_def ?? "",
    engDict,
    engShloka: row.eng_shloka ?? "",
    sanskritShloka: row.sanskrit_shloka ?? "",
    hindiDef: row.hindi_def ?? "",
    hindiShloka: row.hindi_shloka ?? "",
    teluguDef: row.telugu_def ?? "",
    teluguShloka: row.telugu_shloka ?? "",
  };
}

export function shlokaFor(v: Verse, lang: Language): string {
  if (lang === "hi") return v.hindiShloka || v.sanskritShloka;
  if (lang === "te") return v.teluguShloka || v.sanskritShloka;
  return v.sanskritShloka;
}

export function definitionFor(v: Verse, lang: Language): string {
  if (lang === "hi") return v.hindiDef || v.engDef;
  if (lang === "te") return v.teluguDef || v.engDef;
  return v.engDef;
}

function todayStrings(): { date: string; time: string } {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${String(now.getFullYear()).slice(2)}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
}

export function useDB() {
  const db = useSQLiteContext();

  const ensureSettingsTable = async () => {
    await db.execAsync(
      "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);",
    );
  };

  /**
   * Primary verse lookup, keyed by (chapter, verse). `sno` is NOT unique in
   * the bundled DB (701 rows, 640 distinct sno), so never use it as identity.
   */
  const getVerse = async (
    chapter: number,
    verse: number,
  ): Promise<Verse | null> => {
    try {
      const row = await db.getFirstAsync<VerseRow>(
        "SELECT * FROM verses WHERE CAST(chapter AS INTEGER) = ? AND CAST(verse AS INTEGER) = ?;",
        [chapter, verse],
      );
      return row ? toVerse(row) : null;
    } catch (error) {
      console.error("Error fetching verse:", error);
      return null;
    }
  };

  /**
   * Live suggestions for the search box. Understands "2" (whole chapter),
   * "2." / "2.1" (chapter.verse prefix) and "2 11" (space as separator).
   * Returns matches sorted numerically, capped at `limit`.
   */
  const searchVerses = async (
    raw: string,
    limit = 30,
  ): Promise<{ results: VerseRef[]; hasMore: boolean }> => {
    try {
      const q = raw.trim().replace(/\s+/g, ".");
      if (!/^\d+(\.\d*)?$/.test(q)) return { results: [], hasMore: false };

      let rows: { chapter: string; verse: string }[];
      if (q.includes(".")) {
        // Numeric match on chapter + verse prefix. The chapter_verse label
        // column is unreliable (ranges like '1.4-6', truncations like '1.1'
        // for verse 10), so it must not be used for filtering.
        const [chPart, vsPart] = q.split(".");
        rows = await db.getAllAsync<{ chapter: string; verse: string }>(
          `SELECT chapter, verse FROM verses
           WHERE CAST(chapter AS INTEGER) = ? AND verse LIKE ?
           ORDER BY CAST(chapter AS INTEGER), CAST(verse AS INTEGER) LIMIT ?;`,
          [Number(chPart), `${vsPart}%`, limit + 1],
        );
      } else {
        rows = await db.getAllAsync<{ chapter: string; verse: string }>(
          `SELECT chapter, verse FROM verses WHERE CAST(chapter AS INTEGER) = ?
           ORDER BY CAST(verse AS INTEGER) LIMIT ?;`,
          [Number(q), limit + 1],
        );
      }
      const results = rows
        .slice(0, limit)
        .map((r) => ({ chapter: Number(r.chapter), verse: Number(r.verse) }));
      return { results, hasMore: rows.length > limit };
    } catch (error) {
      console.error("Error searching verses:", error);
      return { results: [], hasMore: false };
    }
  };

  /** Deterministic verse for a given calendar date, over all 701 rows. */
  const getVerseForDate = async (date: Date): Promise<Verse | null> => {
    const rows = await db.getAllAsync<{ chapter: string; verse: string }>(
      "SELECT chapter, verse FROM verses ORDER BY rowid;",
    );
    if (rows.length === 0) return null;
    // Calendar day-of-year (Jan 1 = 1), computed from month/day parts so
    // DST transitions can't shift it. Matches the widget's
    // Calendar.DAY_OF_YEAR mapping exactly; millis/86400000 division
    // lags by one after spring-forward in DST zones.
    const y = date.getFullYear();
    const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
    const monthDays = [
      31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
    ];
    let dayOfYear = date.getDate();
    for (let m = 0; m < date.getMonth(); m++) dayOfYear += monthDays[m] ?? 0;
    const idx =
      ((dayOfYear % rows.length) + rows.length) % rows.length;
    const pick = rows[idx];
    return getVerse(Number(pick.chapter), Number(pick.verse));
  };

  /** Deterministic verse of the day: day-of-year mapped onto the verse list. */
  const getVerseOfDay = async (): Promise<Verse | null> =>
    getVerseForDate(new Date());

  /** Neighbour verse with wrap-around over rowid order, so every one of the
   * 701 rows (including sno-shadowed verses) is reachable. */
  const getAdjacentVerse = async (
    chapter: number,
    verse: number,
    dir: 1 | -1,
  ): Promise<Verse | null> => {
    try {
      const rows = await db.getAllAsync<{ chapter: string; verse: string }>(
        "SELECT chapter, verse FROM verses ORDER BY rowid;",
      );
      const i = rows.findIndex(
        (r) => Number(r.chapter) === chapter && Number(r.verse) === verse,
      );
      if (i === -1 || rows.length === 0) return null;
      const n = rows[(i + dir + rows.length) % rows.length];
      return getVerse(Number(n.chapter), Number(n.verse));
    } catch (error) {
      console.error("Error stepping to adjacent verse:", error);
      return null;
    }
  };

  const recordVisit = async (chapter: number, verse: number) => {
    try {
      const last = await db.getFirstAsync<{ chapter: string; verse: string }>(
        "SELECT chapter, verse FROM history ORDER BY rowid DESC LIMIT 1;",
      );
      if (
        last &&
        Number(last.chapter) === chapter &&
        Number(last.verse) === verse
      ) {
        return;
      }
      const { date, time } = todayStrings();
      await db.runAsync(
        "INSERT INTO history (date, time, chapter, verse) VALUES (?, ?, ?, ?);",
        [date, time, String(chapter), String(verse)],
      );
    } catch (error) {
      console.error("Error recording history:", error);
    }
  };

  const getHistory = async (): Promise<HistoryEntry[]> => {
    try {
      const rows = await db.getAllAsync<{
        rowid: number;
        date: string;
        time: string;
        chapter: string;
        verse: string;
      }>("SELECT rowid, date, time, chapter, verse FROM history ORDER BY rowid DESC LIMIT 500;");
      return rows.map((r) => ({
        id: r.rowid,
        date: r.date,
        time: r.time,
        chapter: Number(r.chapter),
        verse: Number(r.verse),
      }));
    } catch (error) {
      console.error("Error fetching history:", error);
      return [];
    }
  };

  const clearHistory = async () => {
    try {
      await db.runAsync("DELETE FROM history;");
    } catch (error) {
      console.error("Error clearing history:", error);
    }
  };

  const getSetting = async (key: string): Promise<string | null> => {
    try {
      await ensureSettingsTable();
      const row = await db.getFirstAsync<{ value: string }>(
        "SELECT value FROM settings WHERE key = ?;",
        [key],
      );
      return row?.value ?? null;
    } catch (error) {
      console.error("Error reading setting:", error);
      return null;
    }
  };

  const setSetting = async (key: string, value: string) => {
    try {
      await ensureSettingsTable();
      await db.runAsync(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value;",
        [key, value],
      );
    } catch (error) {
      console.error("Error writing setting:", error);
    }
  };

  return {
    getVerse,
    searchVerses,
    getVerseOfDay,
    getVerseForDate,
    getAdjacentVerse,
    recordVisit,
    getHistory,
    clearHistory,
    getSetting,
    setSetting,
  };
}
