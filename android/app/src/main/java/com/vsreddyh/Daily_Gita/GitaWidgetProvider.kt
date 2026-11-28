package com.vsreddyh.Daily_Gita

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.database.sqlite.SQLiteDatabase
import android.widget.RemoteViews
import java.io.File

/**
 * Home-screen widget showing a random verse. The refresh button picks a new
 * random verse straight from the bundled gita.db (no need to open the app).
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

    fun updateAllWidgets(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(
        ComponentName(context, GitaWidgetProvider::class.java)
      )
      for (id in ids) renderWidget(context, manager, id)
    }

    fun saveVerse(context: Context, shloka: String, reference: String) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        .edit()
        .putString(KEY_SHLOKA, shloka)
        .putString(KEY_REF, reference)
        .apply()
    }

    private fun renderWidget(
      context: Context,
      manager: AppWidgetManager,
      appWidgetId: Int
    ) {
      val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      var shloka = prefs.getString(KEY_SHLOKA, null)
      var reference = prefs.getString(KEY_REF, null)
      if (shloka.isNullOrBlank()) {
        val fresh = pickRandomVerse(context)
        if (fresh != null) {
          shloka = fresh.first
          reference = fresh.second
          saveVerse(context, shloka, reference)
        }
      }
      val views = RemoteViews(context.packageName, R.layout.gita_widget)
      views.setTextViewText(R.id.widget_shloka, shloka ?: "Open Daily Gita to begin.")
      views.setTextViewText(R.id.widget_ref, reference ?: "Daily Gita")
      val refresh = Intent(context, GitaWidgetProvider::class.java).apply {
        action = ACTION_REFRESH
      }
      val pending = PendingIntent.getBroadcast(
        context, 0, refresh,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      )
      views.setOnClickPendingIntent(R.id.widget_refresh, pending)
      manager.updateAppWidget(appWidgetId, views)
    }

    /**
     * Reads a random verse directly from the expo-sqlite database file
     * (<files>/SQLite/gita.db) in the language saved by the app.
     */
    fun pickRandomVerse(context: Context): Pair<String, String>? {
      val dbFile = File(context.filesDir, "SQLite/gita.db")
      if (!dbFile.exists()) return null
      var db: SQLiteDatabase? = null
      return try {
        db = SQLiteDatabase.openDatabase(
          dbFile.absolutePath, null, SQLiteDatabase.OPEN_READONLY
        )
        var lang = "en"
        val langCursor = db.rawQuery(
          "SELECT value FROM settings WHERE key = 'language' LIMIT 1", null
        )
        try {
          if (langCursor.moveToFirst()) {
            val v = langCursor.getString(0)
            if (v == "hi" || v == "te") lang = v
          }
        } finally {
          langCursor.close()
        }
        val shlokaCol = when (lang) {
          "hi" -> "hindi_shloka"
          "te" -> "telugu_shloka"
          // English mode shows Latin transliteration so the widget is visibly
          // English (sanskrit_shloka looks identical to Hindi in Devanagari).
          else -> "eng_shloka"
        }
        val cursor = db.rawQuery(
          "SELECT chapter, verse, $shlokaCol FROM verses ORDER BY RANDOM() LIMIT 1",
          null
        )
        try {
          if (!cursor.moveToFirst()) return null
          val chapter = cursor.getString(0)
          val verse = cursor.getString(1)
          var text = cursor.getString(2) ?: return null
          text = text.replace(Regex("\\s+"), " ").trim()
          if (text.length > 200) text = text.take(197).trimEnd() + "…"
          Pair(text, "Chapter $chapter · Verse $verse")
        } finally {
          cursor.close()
        }
      } catch (e: Exception) {
        null
      } finally {
        try { db?.close() } catch (_: Exception) {}
      }
    }

    private fun refreshVerse(context: Context) {
      val fresh = pickRandomVerse(context) ?: return
      saveVerse(context, fresh.first, fresh.second)
    }
  }
}
