package com.asta.mobile

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import java.util.Calendar
import java.util.concurrent.Executors

object WidgetRefresh {
  private val executor = Executors.newSingleThreadExecutor()
  private fun alarm(c: Context) = PendingIntent.getBroadcast(c, 0, Intent(c, WidgetRefreshReceiver::class.java),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  fun schedule(c: Context) {
    val widgets = AppWidgetManager.getInstance(c).getAppWidgetIds(ComponentName(c, AstaWidget::class.java))
    if (widgets.isEmpty()) return
    val midnight = Calendar.getInstance().apply {
      add(Calendar.DAY_OF_YEAR, 1)
      set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
    }.timeInMillis
    c.getSystemService(AlarmManager::class.java).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, midnight, alarm(c))
  }
  fun cancel(c: Context) { c.getSystemService(AlarmManager::class.java).cancel(alarm(c)) }
  fun run(c: Context, pending: BroadcastReceiver.PendingResult) {
    executor.execute {
      try { AstaWidget.refresh(c); schedule(c) } finally { pending.finish() }
    }
  }
}
class WidgetRefreshReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) { WidgetRefresh.run(context, goAsync()) }
}
