package com.vsreddyh.Daily_Gita

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.database.sqlite.SQLiteDatabase
import android.net.Uri
import android.widget.RemoteViews
import java.io.File
import java.util.Calendar

/**
 * Home-screen widget mirroring the app's verse. A fresh pin with an empty
 * cache, or any update on a new day, starts at the verse of the day;
 * in-app navigation pushes the viewed verse for the rest of the day.
 * Tapping the verse or widget background opens its verse in the app
 * (the New verse button refreshes instead); the New
 * verse button picks a random verse straight from the bundled gita.db
 * (no need to open the app) — the random pick then persists until the
 * next app view or midnight rollover.
 * Midnight rollover is checked on every update, including the periodic
 * tick (updatePeriodMillis, best-effort: batched/deferred in Doze).
 */
class GitaWidgetProvider : AppWidgetProvider() {

  override fun onUpdate(
    context: Context,
    appWidgetManager: AppWidgetManager,
    appWidgetIds: IntArray
  ) {
    for (appWidgetId in appWidgetIds) {
      renderWidget(context, appWidgetManager, appWidgetId)
    }
  }

  override fun onDeleted(context: Context, appWidgetIds: IntArray) {
    super.onDeleted(context, appWidgetIds)
    // Last widget removed: drop the mirror cache so the next pin starts
    // fresh at the verse of the day instead of inheriting a stale verse.
    val manager = AppWidgetManager.getInstance(context)
    val remaining = manager.getAppWidgetIds(
      ComponentName(context, GitaWidgetProvider::class.java)
    )
    if (remaining.isEmpty()) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        .edit().clear().apply()
    }
  }

  override fun onReceive(context: Context, intent: Intent) {
    super.onReceive(context, intent)
    if (intent.action == ACTION_REFRESH) {
      refreshVerse(context)
      updateAllWidgets(context)
    }
  }

  companion object {
    const val ACTION_REFRESH = "com.vsreddyh.Daily_Gita.REFRESH_VERSE"
    private const val PREFS = "gita_widget"
    private const val KEY_SHLOKA = "shloka"
    private const val KEY_REF = "reference"
    private const val KEY_CHAPTER = "chapter"
    private const val KEY_VERSE = "verse"
    private const val KEY_DATE = "date"

    data class WidgetVerse(
      val text: String,
      val reference: String,
      val chapter: Int,
      val verse: Int
    )

    fun updateAllWidgets(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(
        ComponentName(context, GitaWidgetProvider::class.java)
      )
      for (id in ids) renderWidget(context, manager, id)
    }

    /** Cache the verse currently shown, tagged with the date it belongs to. */
    fun saveVerse(context: Context, verse: WidgetVerse, date: String = todayKey()) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        .edit()
        .putString(KEY_SHLOKA, verse.text)
        .putString(KEY_REF, verse.reference)
        .putInt(KEY_CHAPTER, verse.chapter)
        .putInt(KEY_VERSE, verse.verse)
        .putString(KEY_DATE, date)
        .apply()
    }

    private fun todayKey(): String {
      val cal = Calendar.getInstance()
      return "%04d-%02d-%02d".format(
        cal.get(Calendar.YEAR),
        cal.get(Calendar.MONTH) + 1,
        cal.get(Calendar.DAY_OF_MONTH)
      )
    }

    private fun renderWidget(
      context: Context,
      manager: AppWidgetManager,
      appWidgetId: Int
    ) {
      // NOTE: this cache is global, not per-widget — every pinned widget
      // mirrors the same verse (the app's verse). Refresh therefore
      // updates all widgets together; that is intended, not a bug.
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      var text = prefs.getString(KEY_SHLOKA, null)
      var reference = prefs.getString(KEY_REF, null)
      var chapter = prefs.getInt(KEY_CHAPTER, -1)
      var verse = prefs.getInt(KEY_VERSE, -1)
      // Widget contract: mirror the app. A fresh pin with an empty cache,
      // or any update on a new day, starts at the verse of the day (same
      // mapping as the app's launch verse); in-app navigation pushes the
      // viewed verse for the rest of the day. An additional pin while the
      // cache is fresh simply joins the mirror instead of resetting it.
      // So widget and app agree at pin/midnight, then the widget follows
      // whatever the user is reading — a deliberate mirror, not a second
      // verse-of-the-day display.
      if (text.isNullOrBlank() || prefs.getString(KEY_DATE, null) != todayKey()) {
        val fresh = pickVerseOfDay(context)
        if (fresh != null) {
          saveVerse(context, fresh)
          text = fresh.text
          reference = fresh.reference
          chapter = fresh.chapter
          verse = fresh.verse
        }
      }
      // Pre-chapter-prefs installs cached text only: recover the numbers
      // from our own "Chapter X · Verse Y" reference format.
      if ((chapter < 0 || verse < 0) && reference != null) {
        val m = Regex("""Chapter\s+(\d+)\s*·\s*Verse\s+(\d+)""").find(reference)
        if (m != null) {
          chapter = m.groupValues[1].toIntOrNull() ?: -1
          verse = m.groupValues[2].toIntOrNull() ?: -1
        }
      }
      val views = RemoteViews(context.packageName, R.layout.gita_widget)
      views.setTextViewText(R.id.widget_shloka, text ?: "Open Daily Gita to begin.")
      views.setTextViewText(R.id.widget_ref, reference ?: "Daily Gita")
      // Tapping the verse opens it in the app via the dailygita:// scheme
      // (MainActivity intent-filter + expo-router chapter/verse params).
      // Request code is per-widget to avoid PendingIntent collisions
      // between widgets (the verse data itself is shared — see above).
      // If the numbers are unknown (unparseable legacy cache), tapping
      // still opens the app instead of doing nothing.
      val openApp = if (chapter > 0 && verse > 0) {
        Intent(
          Intent.ACTION_VIEW,
          Uri.parse("dailygita://?chapter=$chapter&verse=$verse")
        ).apply {
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
      } else {
        context.packageManager.getLaunchIntentForPackage(context.packageName)?.apply {
          flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
      }
      if (openApp != null) {
        val openPending = PendingIntent.getActivity(
          context, appWidgetId, openApp,
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        views.setOnClickPendingIntent(R.id.widget_shloka, openPending)
        views.setOnClickPendingIntent(R.id.widget_ref, openPending)
        views.setOnClickPendingIntent(R.id.widget_root, openPending)
      }
      val refresh = Intent(context, GitaWidgetProvider::class.java).apply {
        action = ACTION_REFRESH
      }
      val pending = PendingIntent.getBroadcast(
        context, appWidgetId, refresh,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      views.setOnClickPendingIntent(R.id.widget_refresh, pending)
      manager.updateAppWidget(appWidgetId, views)
    }

    private fun openDb(context: Context): SQLiteDatabase? {
      val dbFile = File(context.filesDir, "SQLite/gita.db")
      if (!dbFile.exists()) return null
      return try {
        SQLiteDatabase.openDatabase(
          dbFile.absolutePath, null, SQLiteDatabase.OPEN_READONLY
        )
      } catch (e: Exception) {
        null
      }
    }

    /** Language saved by the app; widget script follows the app. */
    private fun readLanguage(db: SQLiteDatabase): String {
      val langCursor = db.rawQuery(
        "SELECT value FROM settings WHERE key = 'language' LIMIT 1", null
      )
      try {
        if (langCursor.moveToFirst()) {
          val v = langCursor.getString(0)
          if (v == "hi" || v == "te") return v
        }
      } catch (e: Exception) {
      } finally {
        langCursor.close()
      }
      return "en"
    }

    private fun shlokaColumn(lang: String): String = when (lang) {
      "hi" -> "hindi_shloka"
      "te" -> "telugu_shloka"
      // English mode shows Latin transliteration so the widget is visibly
      // English (sanskrit_shloka looks identical to Hindi in Devanagari).
      else -> "eng_shloka"
    }

    private fun readVerse(cursor: android.database.Cursor): WidgetVerse? {
      if (!cursor.moveToFirst()) return null
      val chapter = cursor.getString(0)?.toIntOrNull() ?: return null
      val verse = cursor.getString(1)?.toIntOrNull() ?: return null
      var text = cursor.getString(2) ?: return null
      text = text.replace(Regex("\\s+"), " ").trim()
      if (text.length > 200) text = text.take(197).trimEnd() + "…"
      return WidgetVerse(text, "Chapter $chapter · Verse $verse", chapter, verse)
    }

    /**
     * Reads a random verse directly from the expo-sqlite database file
     * (<files>/SQLite/gita.db) in the language saved by the app.
     */
    fun pickRandomVerse(context: Context): WidgetVerse? {
      val db = openDb(context) ?: return null
      return try {
        val cursor = db.rawQuery(
          "SELECT chapter, verse, ${shlokaColumn(readLanguage(db))} FROM verses ORDER BY RANDOM() LIMIT 1",
          null
        )
        try {
          readVerse(cursor)
        } finally {
          cursor.close()
        }
      } catch (e: Exception) {
        null
      } finally {
        try { db.close() } catch (_: Exception) {}
      }
    }

    /**
     * Verse of the day: same deterministic mapping the app uses
     * (day-of-year over rowid order), so widget and app agree.
     */
    fun pickVerseOfDay(context: Context): WidgetVerse? {
      val db = openDb(context) ?: return null
      return try {
        val countCursor = db.rawQuery("SELECT COUNT(*) FROM verses", null)
        val count = try {
          if (countCursor.moveToFirst()) countCursor.getInt(0) else 0
        } finally {
          countCursor.close()
        }
        if (count == 0) return null
        val idx = Calendar.getInstance().get(Calendar.DAY_OF_YEAR) % count
        val cursor = db.rawQuery(
          "SELECT chapter, verse, ${shlokaColumn(readLanguage(db))} FROM verses ORDER BY rowid LIMIT 1 OFFSET $idx",
          null
        )
        try {
          readVerse(cursor)
        } finally {
          cursor.close()
        }
      } catch (e: Exception) {
        null
      } finally {
        try { db.close() } catch (_: Exception) {}
      }
    }

    private fun refreshVerse(context: Context) {
      val fresh = pickRandomVerse(context) ?: return
      saveVerse(context, fresh)
    }
  }
}
