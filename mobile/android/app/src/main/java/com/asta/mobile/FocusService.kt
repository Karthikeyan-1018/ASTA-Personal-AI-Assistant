package com.asta.mobile

import android.app.*
import android.content.Context
import android.content.Intent
import android.os.*
import org.json.JSONArray
import org.json.JSONObject

class FocusService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private val tick = object : Runnable {
    override fun run() {
      val state = read(this@FocusService)
      if (state == null || state.optLong("end") == 0L) {
        stopSelf()
        return
      }
      if (System.currentTimeMillis() >= state.getLong("end")) {
        finish(this@FocusService, state)
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
      } else handler.postDelayed(this, 1000)
    }
  }
  override fun onBind(intent: Intent?): IBinder? = null
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val state = read(this)
    if (state == null || state.optLong("end") == 0L) {
      stopSelf()
      return START_NOT_STICKY
    }
    if (state.getLong("end") <= System.currentTimeMillis()) {
      finish(this, state)
      stopSelf()
      return START_NOT_STICKY
    }
    val manager = getSystemService(NotificationManager::class.java)
    if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(
      NotificationChannel("asta-focus", "Focus timer", NotificationManager.IMPORTANCE_LOW))
    val open = PendingIntent.getActivity(this, 20, Intent(this, MainActivity::class.java)
      .setAction(Intent.ACTION_MAIN).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    @Suppress("DEPRECATION")
    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, "asta-focus") else Notification.Builder(this)
    val notification = builder.setSmallIcon(android.R.drawable.ic_media_play)
      .setContentTitle(if (state.optString("type") == "break") "ASTA break" else "ASTA focus")
      .setContentText(if (state.isNull("title")) "Focus timer running" else state.optString("title").ifEmpty { "Focus timer running" })
      .setContentIntent(open).setOngoing(true).setWhen(state.getLong("end"))
      .setUsesChronometer(true)
    if (Build.VERSION.SDK_INT >= 24) notification.setChronometerCountDown(true)
    startForeground(42, notification.build())
    handler.removeCallbacks(tick)
    handler.post(tick)
    return START_STICKY
  }
  override fun onDestroy() {
    handler.removeCallbacks(tick)
    super.onDestroy()
  }
  companion object {
    private fun prefs(c: Context) = c.getSharedPreferences("asta-focus", Context.MODE_PRIVATE)
    @Synchronized fun read(c: Context): JSONObject? = prefs(c).getString("state", null)?.let { JSONObject(it) }
    @Synchronized fun save(c: Context, state: JSONObject?) {
      prefs(c).edit().putString("state", state?.toString()).commit()
    }
    @Synchronized fun pending(c: Context) = JSONArray(prefs(c).getString("pending", "[]"))
    @Synchronized fun finish(c: Context, state: JSONObject) {
      if (read(c)?.optString("id") != state.optString("id")) return
      val queue = pending(c)
      queue.put(state)
      prefs(c).edit().putString("pending", queue.toString()).remove("state").commit()
    }
    @Synchronized fun acknowledge(c: Context, id: String) {
      val old = pending(c)
      val next = JSONArray()
      for (i in 0 until old.length()) if (old.getJSONObject(i).optString("id") != id) next.put(old.getJSONObject(i))
      prefs(c).edit().putString("pending", next.toString()).commit()
    }
  }
}
