package com.asta.mobile

import android.content.BroadcastReceiver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.database.DatabaseUtils
import android.database.sqlite.SQLiteDatabase
import android.util.Log
import org.json.JSONObject
import org.json.JSONArray
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.Executors

class WidgetAction : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val uri = intent.data ?: return
    val id = uri.lastPathSegment ?: return
    if (uri.host == "open") {
      try { AstaWidget.open(context, "asta://task/" + android.net.Uri.encode(id)).send() }
      catch (_: Exception) { }
      return
    }
    if (uri.host != "toggle") return
    val pending = goAsync()
    executor.execute {
      try {
        val result = toggle(context, id)
        if (result != null) {
          val (done, next) = result
          if (done) PlannerAlarms.updateTask(context, id, null, null, null)
          else {
            val task = WidgetStore.task(context, id)
            if (task != null) PlannerAlarms.updateTask(context, id, task.title, task.date, task.time)
          }
          if (next != null) PlannerAlarms.updateTask(context, next.id, next.title, next.date, next.time)
        }
      } catch (e: Exception) { Log.w("ASTAWidget", "Could not update task", e) }
      finally { AstaWidget.refresh(context); pending.finish() }
    }
  }
  companion object {
    private val executor = Executors.newSingleThreadExecutor()
    fun toggleIntent(c: Context, id: String): android.app.PendingIntent =
      android.app.PendingIntent.getBroadcast(c, 0, Intent(c, WidgetAction::class.java)
        .setData(android.net.Uri.parse("asta-widget://toggle/" + android.net.Uri.encode(id))),
        android.app.PendingIntent.FLAG_UPDATE_CURRENT or android.app.PendingIntent.FLAG_IMMUTABLE)
    private fun iso() = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
      timeZone = TimeZone.getTimeZone("UTC")
    }.format(java.util.Date())
    private fun payload(values: ContentValues): JSONObject {
      val json = JSONObject()
      for ((key, value) in values.valueSet()) {
        when (key) {
          "tags_json", "subtasks_json" -> {
            val name = if (key == "tags_json") "tags" else "subtasks"
            json.put(name, try { JSONArray(value?.toString() ?: "[]") } catch (_: Exception) { JSONArray() })
          }
          "is_completed" -> json.put(key, value?.toString() == "1")
          else -> json.put(key, value ?: JSONObject.NULL)
        }
      }
      return json
    }
    private fun queue(db: SQLiteDatabase, id: String, operation: String, values: ContentValues, now: String) {
      val row = ContentValues().apply {
        put("id", "sq-" + UUID.randomUUID()); put("entity_type", "task"); put("entity_id", id)
        put("operation", operation); put("payload_json", payload(values).toString())
        put("created_at", now); put("retry_count", 0); put("status", "queued")
      }
      db.insertOrThrow("sync_queue", null, row)
    }
    private fun nextDate(date: String?, rule: JSONObject): String? {
      val kind = rule.optString("kind")
      if (kind !in listOf("daily", "weekly", "monthly")) return null
      val format = SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false }
      val day = Calendar.getInstance()
      if (date != null) day.time = format.parse(date) ?: return null
      when (kind) {
        "daily" -> day.add(Calendar.DAY_OF_YEAR, 1)
        "weekly" -> {
          val weekdays = rule.optJSONArray("weekdays")
          val valid = (0 until (weekdays?.length() ?: 0)).map { weekdays!!.optInt(it, -1) }.filter { it in 0..6 }
          val wanted = if (valid.isEmpty()) listOf(day.get(Calendar.DAY_OF_WEEK) - 1) else valid
          do { day.add(Calendar.DAY_OF_YEAR, 1) } while (day.get(Calendar.DAY_OF_WEEK) - 1 !in wanted)
        }
        "monthly" -> {
          val wanted = rule.optInt("monthDay", day.get(Calendar.DAY_OF_MONTH)).coerceIn(1, 31)
          day.set(Calendar.DAY_OF_MONTH, 1); day.add(Calendar.MONTH, 1)
          day.set(Calendar.DAY_OF_MONTH, minOf(wanted, day.getActualMaximum(Calendar.DAY_OF_MONTH)))
        }
      }
      return format.format(day.time)
    }
    private fun toggle(c: Context, id: String): Pair<Boolean, WidgetTask?>? {
      val file = c.getDatabasePath("asta-mobile.db")
      if (!file.exists()) return null
      SQLiteDatabase.openDatabase(file.path, null, SQLiteDatabase.OPEN_READWRITE).use { db ->
        db.beginTransaction()
        try {
          val values = ContentValues()
          val found = db.rawQuery("SELECT * FROM mobile_tasks WHERE local_id = ? AND status != 'cancelled'", arrayOf(id)).use { cursor ->
            if (cursor.moveToFirst()) { DatabaseUtils.cursorRowToContentValues(cursor, values); true } else false
          }
          if (!found) return null
          val done = values.getAsInteger("is_completed") != 1
          val now = iso()
          values.put("is_completed", if (done) 1 else 0)
          values.put("status", if (done) "completed" else "pending")
          if (done) values.put("completed_at", now) else values.putNull("completed_at")
          values.put("updated_at", now); values.put("sync_state", "pending_sync"); values.putNull("sync_error")
          db.update("mobile_tasks", values, "local_id = ?", arrayOf(id))
          queue(db, id, "UPDATE", values, now)
          var next: WidgetTask? = null
          if (done) db.rawQuery("SELECT repeat_json, series_id, next_generated FROM task_local_details WHERE task_id = ?", arrayOf(id)).use { cursor ->
            if (cursor.moveToFirst() && !cursor.isNull(0) && cursor.getInt(2) == 0) {
              val rule = JSONObject(cursor.getString(0))
              val date = nextDate(values.getAsString("due_date"), rule)
              if (date != null) {
                val nextId = "repeat-" + id
                val existing = DatabaseUtils.queryNumEntries(db, "mobile_tasks", "local_id = ?", arrayOf(nextId)) > 0
                if (!existing) {
                  val copy = ContentValues(values).apply {
                    put("local_id", nextId); putNull("server_id"); put("due_date", date)
                    put("is_completed", 0); put("status", "pending"); putNull("completed_at")
                    put("created_at", now); put("updated_at", now)
                    try {
                      val subtasks = JSONArray(getAsString("subtasks_json") ?: "[]")
                      for (i in 0 until subtasks.length()) subtasks.optJSONObject(i)?.put("is_completed", false)
                      put("subtasks_json", subtasks.toString())
                    } catch (_: Exception) { }
                  }
                  db.insertOrThrow("mobile_tasks", null, copy)
                  queue(db, nextId, "CREATE", copy, now)
                  next = WidgetTask(nextId, copy.getAsString("title"), false, date, copy.getAsString("due_time"),
                    copy.getAsString("priority"), copy.getAsString("tags_json"), null)
                }
                val detail = ContentValues().apply {
                  put("task_id", nextId); put("repeat_json", rule.toString())
                  put("series_id", cursor.getString(1) ?: id); put("generated_from", id)
                }
                db.insertWithOnConflict("task_local_details", null, detail, SQLiteDatabase.CONFLICT_IGNORE)
                db.execSQL("UPDATE task_local_details SET next_generated = 1 WHERE task_id = ?", arrayOf(id))
              }
            }
          }
          db.setTransactionSuccessful()
          return Pair(done, next)
        } finally { db.endTransaction() }
      }
    }
  }
}
