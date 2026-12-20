package com.asta.mobile

import android.app.*
import android.content.*
import android.database.sqlite.SQLiteDatabase
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

object PlannerAlarms {
  private fun prefs(c: Context) = c.getSharedPreferences("asta-planner-alarms", Context.MODE_PRIVATE)
  private fun intent(c: Context, id: String) = Intent(c, PlannerAlarmReceiver::class.java)
    .setData(Uri.parse("asta-alarm://" + Uri.encode(id))).putExtra("id", id)
  private fun pending(c: Context, id: String) = PendingIntent.getBroadcast(c, 0, intent(c, id),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  fun exactAvailable(c: Context): Boolean =
    Build.VERSION.SDK_INT < 31 || c.getSystemService(AlarmManager::class.java).canScheduleExactAlarms()
  fun schedule(c: Context, item: JSONObject) {
    val manager = c.getSystemService(AlarmManager::class.java)
    val time = item.getLong("time")
    if (time <= System.currentTimeMillis()) return
    val action = pending(c, item.getString("id"))
    if (item.optBoolean("exact") && exactAvailable(c)) {
      try { manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, action); return }
      catch (_: SecurityException) { }
    }
    manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, action)
  }
  @Synchronized fun replace(c: Context, items: JSONArray) {
    val old = JSONArray(prefs(c).getString("items", "[]"))
    val manager = c.getSystemService(AlarmManager::class.java)
    for (i in 0 until old.length()) manager.cancel(pending(c, old.getJSONObject(i).getString("id")))
    prefs(c).edit().putString("items", items.toString()).commit()
    for (i in 0 until items.length()) schedule(c, items.getJSONObject(i))
  }
  @Synchronized fun updateTask(c: Context, id: String, title: String?, date: String?, time: String?) {
    val old = JSONArray(prefs(c).getString("items", "[]"))
    val updated = JSONArray()
    for (i in 0 until old.length()) {
      val item = old.getJSONObject(i)
      if (item.getString("id") != "deadline-" + id) updated.put(item)
    }
    if (title != null && date != null) {
      try {
        val file = c.getDatabasePath("asta-mobile.db")
        val settings = SQLiteDatabase.openDatabase(file.path, null, SQLiteDatabase.OPEN_READONLY).use { db ->
          db.rawQuery("SELECT value FROM mobile_settings WHERE key = 'plannerNotifications'", null).use { cursor ->
            if (cursor.moveToFirst()) JSONObject(cursor.getString(0)) else JSONObject()
          }
        }
        if (settings.optBoolean("enabled") && settings.optBoolean("deadlines", true)) {
          val dueTime = time ?: "09:00"
          val due = SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US).parse(date + " " + dueTime)?.time ?: 0L
          val at = due - settings.optLong("leadMinutes", 60L) * 60000
          if (at > System.currentTimeMillis()) updated.put(JSONObject().put("id", "deadline-" + id)
            .put("kind", "deadline").put("title", "Deadline approaching").put("body", title + " is due at " + dueTime)
            .put("time", at).put("exact", settings.optBoolean("exact"))
            .put("url", "asta://task/" + Uri.encode(id)))
        }
      } catch (e: Exception) { android.util.Log.w("ASTAWidget", "Could not update task reminder", e) }
    }
    c.getSystemService(AlarmManager::class.java).cancel(pending(c, "deadline-" + id))
    prefs(c).edit().putString("items", updated.toString()).commit()
    for (i in 0 until updated.length()) {
      val item = updated.getJSONObject(i)
      if (item.getString("id") == "deadline-" + id) schedule(c, item)
    }
  }
  @Synchronized fun restore(c: Context) {
    val items = JSONArray(prefs(c).getString("items", "[]"))
    for (i in 0 until items.length()) {
      val item = items.getJSONObject(i)
      if (item.has("daily") && item.getLong("time") <= System.currentTimeMillis()) advance(item)
      schedule(c, item)
    }
    prefs(c).edit().putString("items", items.toString()).commit()
  }
  private fun advance(item: JSONObject) {
    val parts = item.getString("daily").split(":").map { it.toInt() }
    val next = Calendar.getInstance().apply {
      set(Calendar.HOUR_OF_DAY, parts[0]); set(Calendar.MINUTE, parts[1])
      set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
      if (timeInMillis <= System.currentTimeMillis()) add(Calendar.DAY_OF_YEAR, 1)
    }
    item.put("time", next.timeInMillis)
  }
  @Synchronized fun deliver(c: Context, id: String) {
    val items = JSONArray(prefs(c).getString("items", "[]"))
    val updated = JSONArray()
    for (i in 0 until items.length()) {
      val item = items.getJSONObject(i)
      if (item.getString("id") != id) { updated.put(item); continue }
      val kind = item.getString("kind")
      val body = if (kind == "morning") morningSummary(c) else item.optString("body")
      show(c, id, kind, item.optString("title"), body, item.optString("url", "asta://tasks"))
      if (item.has("daily")) { advance(item); updated.put(item); schedule(c, item) }
    }
    prefs(c).edit().putString("items", updated.toString()).commit()
  }
  private fun morningSummary(c: Context): String {
    val file = c.getDatabasePath("asta-mobile.db")
    if (!file.exists()) return "No tasks today."
    return try {
      val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(java.util.Date())
      SQLiteDatabase.openDatabase(file.path, null, SQLiteDatabase.OPEN_READONLY).use { db ->
        val names = mutableListOf<String>()
        db.rawQuery("SELECT title, due_time FROM mobile_tasks WHERE due_date = ? AND is_completed = 0 AND status NOT IN ('completed','cancelled') ORDER BY CASE priority WHEN 'urgent' THEN 4 WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END DESC, due_time", arrayOf(today)).use { cursor ->
          while (cursor.moveToNext()) names.add(cursor.getString(0) + (cursor.getString(1)?.let { " at " + it } ?: ""))
        }
        if (names.isEmpty()) "No tasks or deadlines today." else names.joinToString("; ")
      }
    } catch (_: Exception) { "Open ASTA to see today's plan." }
  }
  fun test(c: Context): Boolean = show(c, "planner-test", "morning", "ASTA planning test",
    "Planning notifications are ready.", "asta://tasks")
  private fun show(c: Context, id: String, kind: String, title: String, body: String, url: String): Boolean {
    val manager = c.getSystemService(NotificationManager::class.java)
    if (!manager.areNotificationsEnabled()) return false
    val channel = "asta-plan-" + kind
    if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel(channel,
      when (kind) { "deadline" -> "Deadline alerts"; "morning" -> "Morning summaries"; else -> "Evening planning" },
      NotificationManager.IMPORTANCE_DEFAULT))
    if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(channel)?.importance == NotificationManager.IMPORTANCE_NONE)
      return false
    val open = PendingIntent.getActivity(c, 0, Intent(Intent.ACTION_VIEW, Uri.parse(url), c, MainActivity::class.java)
      .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(c, channel) else Notification.Builder(c)
    try {
      manager.notify(id.hashCode(), builder.setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle(title)
        .setContentText(body).setStyle(Notification.BigTextStyle().bigText(body)).setContentIntent(open).setAutoCancel(true).build())
      return true
    } catch (_: SecurityException) { return false }
  }
}
class PlannerAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) { intent.getStringExtra("id")?.let { PlannerAlarms.deliver(context, it) } }
}
class PlannerBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action !in listOf(Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_TIME_CHANGED,
        Intent.ACTION_TIMEZONE_CHANGED, Intent.ACTION_DATE_CHANGED)) return
    if (intent.action == Intent.ACTION_BOOT_COMPLETED) PlannerAlarms.restore(context)
    WidgetRefresh.run(context, goAsync())
  }
}
