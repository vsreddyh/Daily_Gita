import { useSQLiteContext } from "expo-sqlite";

export type Language = "en" | "hi" | "te";

export interface Verse {
  sno: number;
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
  nextSno: number;
  prevSno: number;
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
    sno: Number(row.sno),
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
    nextSno: Number(row.next),
    prevSno: Number(row.prev),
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

  const getVerseBySno = async (sno: number): Promise<Verse | null> => {
    try {
      const row = await db.getFirstAsync<VerseRow>(
        "SELECT * FROM verses WHERE CAST(sno AS INTEGER) = ?;",
        [sno],
      );
      return row ? toVerse(row) : null;
    } catch (error) {
      console.error("Error fetching verse by sno:", error);
      return null;
    }
  };

  const getSno = async (
    chapter: number,
    verse: number,
  ): Promise<number | null> => {
    try {
      const row = await db.getFirstAsync<{ sno: string }>(
        "SELECT sno FROM verses WHERE CAST(chapter AS INTEGER) = ? AND CAST(verse AS INTEGER) = ?;",
        [chapter, verse],
      );
      return row ? Number(row.sno) : null;
    } catch (error) {
      console.error("Error resolving chapter/verse:", error);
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
        rows = await db.getAllAsync<{ chapter: string; verse: string }>(
          `SELECT chapter, verse FROM verses WHERE chapter_verse LIKE ? ESCAPE '\\'
           ORDER BY CAST(chapter AS INTEGER), CAST(verse AS INTEGER) LIMIT ?;`,
          [q.replace(/%/g, "") + "%", limit + 1],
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

  const getTotalCount = async (): Promise<number> => {    try {
      const row = await db.getFirstAsync<{ n: number }>(
        "SELECT COUNT(*) AS n FROM verses;",
      );
      return row?.n ?? 0;
    } catch (error) {
      console.error("Error counting verses:", error);
      return 0;
    }
  };

  /** Deterministic verse for a given calendar date. */
  const getVerseForDate = async (date: Date): Promise<Verse | null> => {
    const total = await getTotalCount();
    if (total <= 0) return null;
    const rows = await db.getAllAsync<{ sno: string }>(
      "SELECT sno FROM verses ORDER BY CAST(sno AS INTEGER);",
    );
    if (rows.length === 0) return null;
    const start = new Date(date.getFullYear(), 0, 0);
    const dayOfYear = Math.floor(
      (date.getTime() - start.getTime()) / 86_400_000,
    );
    const idx =
      ((dayOfYear % rows.length) + rows.length) % rows.length;
    return getVerseBySno(Number(rows[idx].sno));
  };

  /** Deterministic verse of the day: day-of-year mapped onto the verse list. */
  const getVerseOfDay = async (): Promise<Verse | null> =>
    getVerseForDate(new Date());

  /**
   * Neighbour verse with wrap-around over the real sno list. `next`/`prev`
   * columns already wrap, but fall back to positional wrap (over distinct
   * sno, not COUNT(*), which counts duplicate rows) if a link is missing.
   */
  const getAdjacentSno = async (
    sno: number,
    dir: 1 | -1,
  ): Promise<number | null> => {
    const v = await getVerseBySno(sno);
    if (!v) return null;
    const link = dir === 1 ? v.nextSno : v.prevSno;
    if (Number.isInteger(link) && link !== sno) {
      const lv = await getVerseBySno(link);
      if (lv) return link;
    }
    const rows = await db.getAllAsync<{ sno: string }>(
      "SELECT sno FROM verses ORDER BY CAST(sno AS INTEGER);",
    );
    const snos = [...new Set(rows.map((r) => Number(r.sno)))].sort(
      (a, b) => a - b,
    );
    const i = snos.indexOf(sno);
    if (i === -1 || snos.length === 0) return null;
    return snos[(i + dir + snos.length) % snos.length];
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
    getVerseBySno,
    getSno,
    searchVerses,
    getTotalCount,
    getVerseOfDay,
    getVerseForDate,
    recordVisit,
    getHistory,
    clearHistory,
    getSetting,
    setSetting,
    getAdjacentSno,
  };
}
