package com.asta.mobile

import android.text.SpannableString
import android.text.style.StrikethroughSpan
import android.view.View
import android.widget.RemoteViews
import android.content.Context
import java.text.SimpleDateFormat
import java.util.Locale

object WidgetRows {
  fun bind(c: Context, v: RemoteViews, task: WidgetTask, title: Int, detail: Int, check: Int, dot: Int) {
    val label = SpannableString(task.title)
    if (task.done) label.setSpan(StrikethroughSpan(), 0, label.length, 0)
    v.setTextViewText(title, label)
    v.setTextColor(title, c.getColor(if (task.done) R.color.widget_muted else R.color.widget_text))
    v.setTextViewText(check, if (task.done) "☑" else "☐")
    v.setContentDescription(check, (if (task.done) "Reopen " else "Complete ") + task.title)
    val time = task.time?.let {
      try {
        val parsed = SimpleDateFormat("HH:mm", Locale.US).parse(it)
        parsed?.let { date -> SimpleDateFormat("h:mm a", Locale.getDefault()).format(date) }
      } catch (_: Exception) { it }
    }
    val tags = try {
      val array = org.json.JSONArray(task.tags ?: "[]")
      (0 until array.length()).map { array.optString(it) }.filter { it.isNotBlank() }.joinToString(", ")
    } catch (_: Exception) { "" }
    val date = if (task.date != null && task.date != WidgetStore.today() && !task.done) task.date else null
    val secondary = listOfNotNull(date, time, tags.takeIf { it.isNotEmpty() }).joinToString(" · ")
    v.setTextViewText(detail, secondary)
    v.setViewVisibility(detail, if (secondary.isEmpty()) View.GONE else View.VISIBLE)
    val color = when (task.priority) {
      "low" -> R.color.widget_low
      "high" -> R.color.widget_high
      "urgent" -> R.color.widget_urgent
      else -> R.color.widget_accent
    }
    v.setTextColor(dot, c.getColor(color))
  }
}
