import { useMemo } from "react";
import { useSQLiteContext } from "expo-sqlite";

export type Language = "en" | "hi" | "te";

/** Result of a settings read that distinguishes "missing key"
 * ({ ok: true, value: null }) from a database failure ({ ok: false }).
 * The plain getSetting collapses both to null, which is fine for
 * best-effort prefs but wrong for progress state (streaks, journeys,
 * last-read) where a failed read must never overwrite real data. */
export interface SettingResult {
  ok: boolean;
  value: string | null;
}

/** Last-read verse ("chapter.verse") and the date it was read
 * (Date#toDateString). Home reopens it on cold start only when the date
 * is today; clearing history clears both. */
export const LAST_VERSE_KEY = "last_verse";
export const LAST_VERSE_DATE_KEY = "last_verse_date";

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

/** A search match: the verse plus a one-line snippet of what matched. */
export interface SearchHit extends VerseRef {
  /** Empty for numeric (chapter.verse) queries. */
  preview: string;
}

/** Collapse separators so "2 11", "2.11" and "2 . 11" all read as
 * chapter.verse. Single place both live search and submit use. */
export function normalizeNumericQuery(raw: string): string {
  return raw.replace(/\s*\.\s*/g, ".").replace(/\s+/g, ".");
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c: string): string => `\\${c}`);
}

/** Shared search tuning, single place both live and submit paths use. */
export const SEARCH_LIMITS = {
  /** Live suggestion rows per keystroke. */
  live: 8,
  /** Submit rows (wider net; generation token guards staleness). */
  submit: 30,
  /** Text queries shorter/longer than this are not searched. */
  minQuery: 2,
  maxQuery: 60,
  /** Snippet window centred on the match. */
  snippet: 90,
  /** Chars of context kept before the match. */
  context: 30,
} as const;

/** 90-char window centred on the query match, with … affixes when trimmed.
 * Falls back to a plain prefix when the query is absent (shouldn't happen
 * for LIKE hits, but harmless if it does).
 */
function centerSnippet(text: string, q: string): string {
  const lower = text.toLowerCase();
  const at = lower.indexOf(q);
  if (at < 0) {
    return text.length > SEARCH_LIMITS.snippet
      ? `${text.slice(0, SEARCH_LIMITS.snippet - 3).trimEnd()}…`
      : text;
  }
  const start = Math.max(0, at - SEARCH_LIMITS.context);
  const end = Math.min(text.length, start + SEARCH_LIMITS.snippet);
  const clipped = text.slice(start, end).trim();
  return `${start > 0 ? "…" : ""}${clipped}${end < text.length ? "…" : ""}`;
}

/**
 * One-line preview centred on the query match. Word-meanings come back
 * as raw JSON, so surface the first matching "word — meaning" entry
 * (centred like any other snippet) instead of the JSON itself.
 */
function buildPreview(matched: string, query: string): string {
  const text = matched.replace(/\s+/g, " ").trim();
  if (text === "") return "";
  const q = query.toLowerCase();
  const trimmed = text.trimStart();
  if (trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed) as unknown;
      if (obj && typeof obj === "object") {
        for (const [word, meaning] of Object.entries(obj)) {
          const entry = `${word} — ${String(meaning)}`;
          if (entry.toLowerCase().includes(q)) {
            return centerSnippet(entry, q);
          }
        }
        // Valid word-meanings JSON but no single entry contains the
        // query (the LIKE hit was on JSON syntax): no useful preview.
        return "";
      }
    } catch {
      // Not usable JSON: fall through to plain snippet logic.
    }
  }
  return centerSnippet(text, q);
}

export interface HistoryEntry {
  id: number;
  date: string;
  time: string;
  chapter: number;
  verse: number;
  /** Where the visit came from: today|browse|jump|search|link|notification|widget|history|journey|saved. */
  source: string | null;
}

/** A user-saved bookmark. Ordered newest-first by callers. */
export interface SavedEntry {
  chapter: number;
  verse: number;
  /** Epoch millis when it was saved. */
  savedAt: number;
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
  const pad = (n: number): string => String(n).padStart(2, "0");
  return {
    date: `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${String(now.getFullYear()).slice(2)}`,
    time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
  };
}

export function useDB(): {
    getVerse: (chapter: number, verse: number) => Promise<Verse | null>;
    searchVerses: (raw: string, limit?: number) => Promise<{ results: SearchHit[]; hasMore: boolean }>;
    getVerseOfDay: () => Promise<Verse | null>;
    getVerseForDate: (date: Date) => Promise<Verse | null>;
    getAdjacentVerse: (chapter: number, verse: number, dir: 1 | -1) => Promise<Verse | null>;
    getChapterOpener: (chapter: number) => Promise<Verse | null>;
    recordVisit: (chapter: number, verse: number, source?: string) => Promise<boolean>;
    getRecentSearches: (limit?: number) => Promise<VerseRef[] | null>;
    getHistory: () => Promise<HistoryEntry[] | null>;
    clearHistory: () => Promise<boolean>;
    isSaved: (chapter: number, verse: number) => Promise<boolean | null>;
    addSaved: (chapter: number, verse: number) => Promise<boolean>;
    removeSaved: (chapter: number, verse: number) => Promise<boolean>;
    getSaved: () => Promise<SavedEntry[] | null>;
    getSetting: (key: string) => Promise<string | null>;
    setSetting: (key: string, value: string) => Promise<void>;
    tryGetSetting: (key: string) => Promise<SettingResult>;
    trySetSetting: (key: string, value: string) => Promise<boolean>;
  } {
  const db = useSQLiteContext();

  const ensureSettingsTable = async (): Promise<void> => {
    await db.execAsync(
      "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);",
    );
  };

  /** Bookmarks live in their own table (never in history), created on
   * first use so upgrades just work. One row per verse. */
  const ensureSavedTable = async (): Promise<void> => {
    await db.execAsync(
      "CREATE TABLE IF NOT EXISTS saved (chapter TEXT NOT NULL, verse TEXT NOT NULL, saved_at INTEGER NOT NULL, PRIMARY KEY (chapter, verse));",
    );
  };

  /** History ships in the bundled DB without a source column on older
   * installs; add it when missing. Fresh tables include it outright. */
  const ensureHistorySchema = async (): Promise<void> => {
    await db.execAsync(
      "CREATE TABLE IF NOT EXISTS history (date TEXT, time TEXT, chapter TEXT, verse TEXT, source TEXT);",
    );
    const cols = await db.getAllAsync<{ name: string }>("PRAGMA table_info(history);");
    if (!cols.some((c: { name: string }): boolean => c.name === "source")) {
      await db.execAsync("ALTER TABLE history ADD COLUMN source TEXT;");
    }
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
   * "2." / "2.1" (chapter.verse prefix) and "2 11" (space as separator);
   * anything else is a text search over shlokas and definitions
   * (transliteration included), same language columns the widget uses.
   * Numeric matches sort numerically; text matches sort canonically.
   */
  const searchVerses = async (
    raw: string,
    limit: number = 30,
  ): Promise<{ results: SearchHit[]; hasMore: boolean }> => {
    try {
      const q = raw.trim();
      if (q === "") return { results: [], hasMore: false };
      const numeric = normalizeNumericQuery(q);
      if (/^\d+(\.\d*)?$/.test(numeric)) {
        let rows: { chapter: string; verse: string }[];
        if (numeric.includes(".")) {
          // Numeric match on chapter + verse prefix. The chapter_verse
          // label column is unreliable (ranges like '1.4-6', truncations
          // like '1.1' for verse 10), so it must not be used for filtering.
          const [chPart, vsPart] = numeric.split(".");
          // Zero-padded prefixes ("2.01") normalize like the exact path
          // (Number("01") === 1); empty prefix ("2.") matches all.
          const vsNorm =
            vsPart === "" ? "" : vsPart.replace(/^0+/, "") || "0";
          rows = await db.getAllAsync<{ chapter: string; verse: string }>(
            `SELECT chapter, verse FROM verses
             WHERE CAST(chapter AS INTEGER) = ? AND verse LIKE ?
             ORDER BY CAST(chapter AS INTEGER), CAST(verse AS INTEGER) LIMIT ?;`,
            [Number(chPart), `${vsNorm}%`, limit + 1],
          );
        } else {
          rows = await db.getAllAsync<{ chapter: string; verse: string }>(
            `SELECT chapter, verse FROM verses WHERE CAST(chapter AS INTEGER) = ?
             ORDER BY CAST(verse AS INTEGER) LIMIT ?;`,
            [Number(numeric), limit + 1],
          );
        }
        const results = rows
          .slice(0, limit)
          .map((r: { chapter: string; verse: string }) => ({
            chapter: Number(r.chapter),
            verse: Number(r.verse),
            preview: "",
          }));
        return { results, hasMore: rows.length > limit };
      }
      // Text search: substring match across shlokas, definitions and the
      // word-meanings dictionary. 701 rows, so LIKE is instant; no FTS
      // index or native rebuild needed (expo.sqlite.enableFTS stays off).
      // Case-insensitive for Latin text via lower(); Devanagari matches
      // as-is. Minimum 2 chars (single-char queries are noise). The dict
      // is raw JSON, so pure-punctuation queries skip it — otherwise
      // '": "'-style syntax would match nearly every row for no reason.
      if (q.length < SEARCH_LIMITS.minQuery || q.length > SEARCH_LIMITS.maxQuery) {
        return { results: [], hasMore: false };
      }
      const like = `%${escapeLike(q)}%`;
      const textCols = [
        "eng_shloka",
        "sanskrit_shloka",
        "hindi_shloka",
        "telugu_shloka",
        "eng_def",
        "hindi_def",
        "telugu_def",
      ];
      const hasWordChar = /[A-Za-z0-9\u00C0-\uD7FF\uE000-\uFFFF]/.test(q);
      const cols = hasWordChar ? [...textCols, "eng_dict"] : textCols;
      const match = cols.map((c: string): string => `lower(${c}) LIKE lower(?) ESCAPE '\\'`).join("\n             OR ");
      const first = cols
        .map((c: string): string => `WHEN lower(${c}) LIKE lower(?) ESCAPE '\\' THEN ${c}`)
        .join("\n        ");
      const likeParams = Array<string>(cols.length * 2).fill(like);
      const rows = await db.getAllAsync<{
        chapter: string;
        verse: string;
        matched: string | null;
      }>(
        `SELECT chapter, verse,
          CASE
        ${first}
            ELSE ''
          END AS matched
         FROM verses
         WHERE ${match}
         ORDER BY CAST(chapter AS INTEGER), CAST(verse AS INTEGER) LIMIT ?;`,
        [...likeParams, limit + 1],
      );
      const results: SearchHit[] = rows.slice(0, limit).map((r: { chapter: string; verse: string; matched: string | null }) => ({
        chapter: Number(r.chapter),
        verse: Number(r.verse),
        preview: buildPreview(r.matched ?? "", q),
      }));
      return { results, hasMore: rows.length > limit };
    } catch (error) {
      console.error("Error searching verses:", error);
      return { results: [], hasMore: false };
    }
  };

  /** Deterministic verse for a given calendar date, over all 701 rows. */
  const getVerseForDate = async (date: Date): Promise<Verse | null> => {
    try {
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
    } catch (error) {
      console.error("Error fetching verse for date:", error);
      return null;
    }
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
        (r: { chapter: string; verse: string }): boolean => Number(r.chapter) === chapter && Number(r.verse) === verse,
      );
      if (i === -1 || rows.length === 0) return null;
      const n = rows[(i + dir + rows.length) % rows.length];
      return getVerse(Number(n.chapter), Number(n.verse));
    } catch (error) {
      console.error("Error stepping to adjacent verse:", error);
      return null;
    }
  };

  /** Latest explicitly searched or jumped-to verses, newest first,
   * deduped. Groups by verse so the limit counts distinct verses, not
   * raw history rows (recordVisit only skips consecutive repeats).
   * Null on read error (callers keep the old list) — an empty list
   * always means genuinely nothing searched yet. */
  const getRecentSearches = async (limit: number = 5): Promise<VerseRef[] | null> => {
    try {
      await ensureHistorySchema();
      const rows = await db.getAllAsync<{ chapter: string; verse: string }>(
        `SELECT chapter, verse, MAX(rowid) AS last_rowid
         FROM history
         WHERE source IN ('search', 'jump')
         GROUP BY chapter, verse
         ORDER BY last_rowid DESC
         LIMIT ?;`,
        [limit],
      );
      const out: VerseRef[] = [];
      for (const r of rows) {
        const chapter = Number(r.chapter);
        const verse = Number(r.verse);
        if (!Number.isInteger(chapter) || !Number.isInteger(verse)) continue;
        out.push({ chapter, verse });
      }
      return out;
    } catch (error) {
      console.error("Error fetching recent searches:", error);
      return null;
    }
  };

  /** First verse of a chapter in rowid order (chapter journeys). */
  const getChapterOpener = async (chapter: number): Promise<Verse | null> => {
    try {
      const row = await db.getFirstAsync<{ chapter: string; verse: string }>(
        "SELECT chapter, verse FROM verses WHERE CAST(chapter AS INTEGER) = ? ORDER BY rowid LIMIT 1;",
        [chapter],
      );
      return row ? getVerse(Number(row.chapter), Number(row.verse)) : null;
    } catch (error) {
      console.error("Error fetching chapter opener:", error);
      return null;
    }
  };

  /** Records a visit unless it duplicates the newest row. Returns false
   * on DB failure so callers can say so instead of implying it landed. */
  const recordVisit = async (chapter: number, verse: number, source?: string): Promise<boolean> => {
    try {
      await ensureHistorySchema();
      const last = await db.getFirstAsync<{ chapter: string; verse: string }>(
        "SELECT chapter, verse FROM history ORDER BY rowid DESC LIMIT 1;",
      );
      if (
        last &&
        Number(last.chapter) === chapter &&
        Number(last.verse) === verse
      ) {
        return true;
      }
      const { date, time } = todayStrings();
      await db.runAsync(
        "INSERT INTO history (date, time, chapter, verse, source) VALUES (?, ?, ?, ?, ?);",
        [date, time, String(chapter), String(verse), source ?? null],
      );
      // Keep the newest 2000 visits so history stays instant to load.
      await db.runAsync(
        "DELETE FROM history WHERE rowid NOT IN (SELECT rowid FROM history ORDER BY rowid DESC LIMIT 2000);",
      );
      return true;
    } catch (error) {
      console.error("Error recording history:", error);
      return false;
    }
  };

  const getHistory = async (): Promise<HistoryEntry[] | null> => {
    try {
      await ensureHistorySchema();
      const rows = await db.getAllAsync<{
        rowid: number;
        date: string;
        time: string;
        chapter: string;
        verse: string;
        source: string | null;
      }>("SELECT rowid, date, time, chapter, verse, source FROM history ORDER BY rowid DESC LIMIT 2000;");
      return rows.map((r: { rowid: number; date: string; time: string; chapter: string; verse: string; source: string | null }) => ({
        id: r.rowid,
        date: r.date,
        time: r.time,
        chapter: Number(r.chapter),
        verse: Number(r.verse),
        source: r.source,
      }));
    } catch (error) {
      console.error("Error fetching history:", error);
      return null;
    }
  };

  const clearHistory = async (): Promise<boolean> => {
    try {
      await ensureHistorySchema();
      await db.runAsync("DELETE FROM history;");
    } catch (error) {
      console.error("Error clearing history:", error);
      return false;
    }
    // Best-effort hygiene, not the clear itself: a failure here must not
    // report the history clear as failed.
    try {
      // Forget the last-read verse too, or the next cold start would
      // reopen the verse just cleared instead of the verse of the day.
      await ensureSettingsTable();
      await db.runAsync(
        "DELETE FROM settings WHERE key IN (?, ?);",
        [LAST_VERSE_KEY, LAST_VERSE_DATE_KEY],
      );
    } catch (error) {
      console.error("Error clearing last-read verse:", error);
    }
    return true;
  };

  /** Null on read error — callers must not treat that as "unsaved". */
  const isSaved = async (chapter: number, verse: number): Promise<boolean | null> => {
    try {
      await ensureSavedTable();
      const row = await db.getFirstAsync<{ chapter: string }>(
        "SELECT chapter FROM saved WHERE chapter = ? AND verse = ?;",
        [String(chapter), String(verse)],
      );
      return row !== null;
    } catch (error) {
      console.error("Error checking bookmark:", error);
      return null;
    }
  };

  /** Inserts a bookmark if missing; never deletes. The add-side twin of
   * removeSaved: single-direction writes can't resurrect or wrongly
   * delete on stale reads. Returns false on DB error. */
  const addSaved = async (chapter: number, verse: number): Promise<boolean> => {
    try {
      await ensureSavedTable();
      await db.runAsync(
        "INSERT OR IGNORE INTO saved (chapter, verse, saved_at) VALUES (?, ?, ?);",
        [String(chapter), String(verse), Date.now()],
      );
      return true;
    } catch (error) {
      console.error("Error adding bookmark:", error);
      return false;
    }
  };

  /** Removes a bookmark if present; never inserts. Paired with
   * addSaved: single-direction writes converge under any interleaving,
   * since neither can resurrect a row deleted elsewhere nor delete a
   * row saved elsewhere. Returns false on DB error (the row may still
   * exist — callers must surface it). */
  const removeSaved = async (chapter: number, verse: number): Promise<boolean> => {
    try {
      await ensureSavedTable();
      await db.runAsync(
        "DELETE FROM saved WHERE chapter = ? AND verse = ?;",
        [String(chapter), String(verse)],
      );
      return true;
    } catch (error) {
      console.error("Error removing bookmark:", error);
      return false;
    }
  };

  /** Bookmarks newest-first, or null on read error (callers must keep
   * the old list, not render an empty one). */
  const getSaved = async (): Promise<SavedEntry[] | null> => {
    try {
      await ensureSavedTable();
      const rows = await db.getAllAsync<{
        chapter: string;
        verse: string;
        saved_at: number;
      }>("SELECT chapter, verse, saved_at FROM saved ORDER BY saved_at DESC, CAST(chapter AS INTEGER), CAST(verse AS INTEGER);");
      return rows.map((r: { chapter: string; verse: string; saved_at: number }) => ({
        chapter: Number(r.chapter),
        verse: Number(r.verse),
        savedAt: r.saved_at,
      }));
    } catch (error) {
      console.error("Error fetching bookmarks:", error);
      return null;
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

  const setSetting = async (key: string, value: string): Promise<void> => {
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

  /** Like setSetting, but reports success so callers can avoid claiming
   * a write that never landed (e.g. starting a journey). */
  const trySetSetting = async (key: string, value: string): Promise<boolean> => {
    try {
      await ensureSettingsTable();
      await db.runAsync(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value;",
        [key, value],
      );
      return true;
    } catch (error) {
      console.error("Error writing setting:", error);
      return false;
    }
  };

  /** Settings read that distinguishes a missing key from a database
   * failure. Use it anywhere a null would overwrite real progress. */
  const tryGetSetting = async (key: string): Promise<SettingResult> => {
    try {
      await ensureSettingsTable();
      const row = await db.getFirstAsync<{ value: string }>(
        "SELECT value FROM settings WHERE key = ?;",
        [key],
      );
      return { ok: true, value: row?.value ?? null };
    } catch (error) {
      console.error("Error reading setting:", error);
      return { ok: false, value: null };
    }
  };

  // Stable identity: every callback below closes over `db` alone, so
  // memoizing keeps one set of functions per database. Without this,
  // screens re-create callbacks each render and effects keyed on them
  // (e.g. Search's focus refresh on every keystroke) re-fire needlessly.
  return useMemo(
    () => ({
      getVerse,
      searchVerses,
      getVerseOfDay,
      getVerseForDate,
      getAdjacentVerse,
      getChapterOpener,
      recordVisit,
      getRecentSearches,
      getHistory,
      clearHistory,
      isSaved,
      addSaved,
      removeSaved,
      getSaved,
      getSetting,
      setSetting,
      tryGetSetting,
      trySetSetting,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db],
  );
}
