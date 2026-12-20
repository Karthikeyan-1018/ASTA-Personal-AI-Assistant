package com.asta.mobile

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class WidgetTask(
  val id: String, val title: String, val done: Boolean, val date: String?,
  val time: String?, val priority: String, val tags: String?, val completedAt: String?
)
data class WidgetData(val tasks: List<WidgetTask>, val next: WidgetTask?, val available: Boolean, val streak: Int = 0, val mode: String = "today")

object WidgetStore {
  fun today() = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
  fun task(c: Context, id: String): WidgetTask? {
    val file = c.getDatabasePath("asta-mobile.db")
    if (!file.exists()) return null
    return try {
      SQLiteDatabase.openDatabase(file.path, null, SQLiteDatabase.OPEN_READONLY).use { db ->
        db.rawQuery("SELECT local_id, title, is_completed, due_date, due_time, priority, tags_json, completed_at FROM mobile_tasks WHERE local_id = ?", arrayOf(id)).use { cursor ->
          if (!cursor.moveToFirst()) null else WidgetTask(cursor.getString(0), cursor.getString(1), cursor.getInt(2) != 0,
            cursor.getString(3), cursor.getString(4), cursor.getString(5), cursor.getString(6), cursor.getString(7))
        }
      }
    } catch (_: Exception) { null }
  }
  fun load(c: Context, mode: String = "today"): WidgetData {
    if (!c.getSharedPreferences("asta-widget", Context.MODE_PRIVATE).getBoolean("signedIn", true))
      return WidgetData(emptyList(), null, false)
    val file = c.getDatabasePath("asta-mobile.db")
    if (!file.exists()) return WidgetData(emptyList(), null, false)
    return try {
      SQLiteDatabase.openDatabase(file.path, null, SQLiteDatabase.OPEN_READONLY).use { db ->
        val tasks = mutableListOf<WidgetTask>()
        val today = today()
        var next: WidgetTask? = null
        val weekEnd = java.util.Calendar.getInstance().apply { add(java.util.Calendar.DAY_OF_YEAR, 7) }.time.let {
          SimpleDateFormat("yyyy-MM-dd", Locale.US).format(it)
        }
        val filter = when (mode) {
          "upcoming" -> "due_date >= ? AND due_date < ?"
          "priority" -> "priority IN ('high','urgent') AND (is_completed = 0 OR due_date = ?)"
          else -> "(due_date = ? OR (is_completed = 0 AND due_date < ?))"
        }
        val args = when (mode) {
          "upcoming" -> arrayOf(today, weekEnd)
          "priority" -> arrayOf(today)
          else -> arrayOf(today, today)
        }
        db.rawQuery("""SELECT local_id, title, is_completed, due_date, due_time, priority, tags_json, completed_at
          FROM mobile_tasks WHERE status != 'cancelled' AND $filter ORDER BY due_date, due_time""", args).use { cursor ->
          while (cursor.moveToNext()) tasks.add(WidgetTask(cursor.getString(0), cursor.getString(1),
            cursor.getInt(2) != 0, cursor.getString(3), cursor.getString(4), cursor.getString(5),
            cursor.getString(6), cursor.getString(7)))
        }
        db.rawQuery("""SELECT local_id, title, is_completed, due_date, due_time, priority, tags_json, completed_at
          FROM mobile_tasks WHERE status != 'cancelled' AND is_completed = 0 AND due_date > ?
          ORDER BY due_date, due_time LIMIT 1""", arrayOf(today)).use { cursor ->
          if (cursor.moveToFirst()) next = WidgetTask(cursor.getString(0), cursor.getString(1), false,
            cursor.getString(3), cursor.getString(4), cursor.getString(5), cursor.getString(6), cursor.getString(7))
        }
        val days = mutableSetOf<String>()
        val local = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        db.rawQuery("SELECT completed_at FROM mobile_tasks WHERE is_completed = 1 AND completed_at IS NOT NULL", null).use { cursor ->
          while (cursor.moveToNext()) {
            val value = cursor.getString(0) ?: continue
            val parsed = listOf("yyyy-MM-dd'T'HH:mm:ss.SSSX", "yyyy-MM-dd'T'HH:mm:ssX").firstNotNullOfOrNull { pattern ->
              try { SimpleDateFormat(pattern, Locale.US).parse(value) } catch (_: Exception) { null }
            }
            if (parsed != null) days.add(local.format(parsed))
          }
        }
        val day = java.util.Calendar.getInstance()
        if (!days.contains(local.format(day.time))) day.add(java.util.Calendar.DAY_OF_YEAR, -1)
        var streak = 0
        while (days.contains(local.format(day.time))) { streak++; day.add(java.util.Calendar.DAY_OF_YEAR, -1) }
        fun priority(value: String) = when (value) { "urgent" -> 4; "high" -> 3; "medium" -> 2; else -> 1 }
        val sorted = tasks.sortedWith(compareBy<WidgetTask> {
          if (it.done) 2 else if (it.date != null && it.date < today) 0 else 1
        }.thenBy { it.date ?: "9999" }.thenBy { it.time ?: "23:59" }.thenByDescending { priority(it.priority) })
        WidgetData(sorted, next, true, streak, mode)
      }
    } catch (_: Exception) { WidgetData(emptyList(), null, false) }
  }
}
