package com.asta.mobile

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class AstaWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    WidgetRefresh.run(context, goAsync())
  }
  override fun onDisabled(context: Context) { WidgetRefresh.cancel(context) }
  override fun onDeleted(context: Context, appWidgetIds: IntArray) {
    for (id in appWidgetIds) WidgetConfigActivity.remove(context, id)
  }
  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
    update(context, manager, id, options)
  }
  companion object {
    fun refresh(context: Context) {
      val manager = AppWidgetManager.getInstance(context)
      for (id in manager.getAppWidgetIds(ComponentName(context, AstaWidget::class.java))) update(context, manager, id)
    }
    @Suppress("DEPRECATION")
    private fun update(c: Context, manager: AppWidgetManager, id: Int, options: Bundle = manager.getAppWidgetOptions(id)) {
      val data = WidgetStore.load(c, WidgetConfigActivity.mode(c, id))
      if (Build.VERSION.SDK_INT >= 31) {
        manager.updateAppWidget(id, RemoteViews(mapOf(
          SizeF(90f, 90f) to small(c, data),
          SizeF(180f, 100f) to medium(c, data, true),
          SizeF(180f, 160f) to medium(c, data),
          SizeF(180f, 230f) to large(c, data, id)
        )))
      } else {
        val width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)
        val height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
        manager.updateAppWidget(id, when {
          width >= 180 && height >= 230 -> large(c, data, id)
          width >= 180 -> medium(c, data, height < 160)
          else -> small(c, data)
        })
      }
      manager.notifyAppWidgetViewDataChanged(id, R.id.widget_list)
    }
    fun open(c: Context, url: String): PendingIntent = PendingIntent.getActivity(c, 0,
      Intent(Intent.ACTION_VIEW, Uri.parse(url), c, MainActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    private fun today(data: WidgetData) =
      if (data.mode == "today") data.tasks.filter { it.date == WidgetStore.today() } else data.tasks
    private fun progress(v: RemoteViews, data: WidgetData) {
      val tasks = today(data)
      val done = tasks.count { it.done }
      v.setTextViewText(R.id.widget_progress_text, "$done of ${tasks.size} done")
      v.setProgressBar(R.id.widget_progress, maxOf(1, tasks.size), done, false)
    }
    private fun header(c: Context, v: RemoteViews, data: WidgetData) {
      v.setTextViewText(R.id.widget_date, SimpleDateFormat("EEE, MMM d", Locale.getDefault()).format(Date()))
      v.setTextViewText(R.id.widget_heading, when (data.mode) {
        "upcoming" -> "ASTA · Upcoming"
        "priority" -> "ASTA · Priority"
        else -> "ASTA · Today"
      })
      v.setOnClickPendingIntent(R.id.widget_add, open(c, "asta://create"))
      v.setViewVisibility(R.id.widget_streak, if (data.streak > 0) View.VISIBLE else View.GONE)
      if (data.streak > 0) v.setTextViewText(R.id.widget_streak, "🔥 ${data.streak}")
    }
    private fun state(c: Context, v: RemoteViews, data: WidgetData) {
      val tasks = today(data)
      val message = when {
        !data.available -> "Open ASTA to get started"
        tasks.isNotEmpty() && tasks.all { it.done } -> if (data.mode == "today") "All done today 🎉" else "All done in this view 🎉"
        tasks.isEmpty() && data.tasks.isEmpty() ->
          if (data.next != null) "All caught up · Next: " + data.next.title else "All caught up · Create your first task"
        tasks.isEmpty() -> "No tasks today"
        else -> null
      }
      v.setViewVisibility(R.id.widget_state, if (message == null) View.GONE else View.VISIBLE)
      if (message != null) {
        v.setTextViewText(R.id.widget_state, message)
        val target = when {
          !data.available -> "asta://home"
          tasks.isEmpty() && data.next != null -> "asta://task/" + Uri.encode(data.next.id)
          tasks.isEmpty() && data.tasks.isEmpty() -> "asta://create"
          else -> "asta://home"
        }
        v.setOnClickPendingIntent(R.id.widget_state, open(c, target))
      }
    }
    private fun small(c: Context, data: WidgetData): RemoteViews {
      val v = RemoteViews(c.packageName, R.layout.widget_small)
      header(c, v, data)
      val tasks = today(data)
      val done = tasks.count { it.done }
      v.setImageViewBitmap(R.id.widget_ring, ring(c, if (tasks.isEmpty()) 0f else done.toFloat() / tasks.size))
      v.setTextViewText(R.id.widget_progress_text, if (data.available) "$done/${tasks.size} done" else "Open ASTA")
      val next = tasks.firstOrNull { !it.done } ?: data.next
      val message = when {
        !data.available -> "Open ASTA to get started"
        tasks.isNotEmpty() && tasks.all { it.done } -> if (data.mode == "today") "All done today 🎉" else "All done in this view 🎉"
        next != null -> "Next: " + next.title
        else -> "All caught up · Create task"
      }
      v.setTextViewText(R.id.widget_next, message)
      v.setOnClickPendingIntent(R.id.widget_next, open(c, when {
        !data.available -> "asta://home"
        next != null -> "asta://task/" + Uri.encode(next.id)
        else -> "asta://create"
      }))
      v.setOnClickPendingIntent(R.id.widget_open, open(c, "asta://home"))
      return v
    }
    private fun medium(c: Context, data: WidgetData, compact: Boolean = false): RemoteViews {
      val v = RemoteViews(c.packageName, if (compact) R.layout.widget_medium_compact else R.layout.widget_medium)
      header(c, v, data)
      progress(v, data)
      state(c, v, data)
      val tasks = data.tasks
      val titles = intArrayOf(R.id.widget_title_1, R.id.widget_title_2, R.id.widget_title_3)
      val details = intArrayOf(R.id.widget_detail_1, R.id.widget_detail_2, R.id.widget_detail_3)
      val checks = intArrayOf(R.id.widget_check_1, R.id.widget_check_2, R.id.widget_check_3)
      val dots = intArrayOf(R.id.widget_dot_1, R.id.widget_dot_2, R.id.widget_dot_3)
      val containers = intArrayOf(R.id.widget_container_1, R.id.widget_container_2, R.id.widget_container_3)
      containers.forEachIndexed { index, row ->
        if (compact && index == 2) return@forEachIndexed
        val task = tasks.getOrNull(index)
        v.setViewVisibility(row, if (task == null) View.GONE else View.VISIBLE)
        if (task != null) {
          WidgetRows.bind(c, v, task, titles[index], details[index], checks[index], dots[index])
          v.setOnClickPendingIntent(row, open(c, "asta://task/" + Uri.encode(task.id)))
          v.setOnClickPendingIntent(checks[index], WidgetAction.toggleIntent(c, task.id))
        }
      }
      if (!data.available) v.setTextViewText(R.id.widget_progress_text, "ASTA")
      v.setOnClickPendingIntent(R.id.widget_open, open(c, "asta://home"))
      return v
    }
    @Suppress("DEPRECATION")
    private fun large(c: Context, data: WidgetData, id: Int): RemoteViews {
      val v = RemoteViews(c.packageName, R.layout.widget_large)
      header(c, v, data)
      progress(v, data)
      state(c, v, data)
      v.setTextViewText(R.id.widget_updated, "Updated " + android.text.format.DateFormat.getTimeFormat(c).format(Date()))
      val service = Intent(c, WidgetTaskList::class.java).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
      service.data = Uri.parse(service.toUri(Intent.URI_INTENT_SCHEME))
      v.setRemoteAdapter(R.id.widget_list, service)
      val template = PendingIntent.getBroadcast(c, id, Intent(c, WidgetAction::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
      v.setPendingIntentTemplate(R.id.widget_list, template)
      v.setOnClickPendingIntent(R.id.widget_open, open(c, "asta://home"))
      v.setOnClickPendingIntent(R.id.widget_focus, open(c, "asta://focus"))
      v.setOnClickPendingIntent(R.id.widget_ask, open(c, "asta://ask"))
      return v
    }
    private fun ring(c: Context, progress: Float): Bitmap {
      val bitmap = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE; strokeWidth = 9f; color = 0xff181d29.toInt()
      }
      canvas.drawCircle(48f, 48f, 38f, paint)
      paint.color = c.getColor(R.color.widget_accent)
      paint.strokeCap = Paint.Cap.ROUND
      canvas.drawArc(10f, 10f, 86f, 86f, -90f, 360f * progress.coerceIn(0f, 1f), false, paint)
      return bitmap
    }
  }
}
