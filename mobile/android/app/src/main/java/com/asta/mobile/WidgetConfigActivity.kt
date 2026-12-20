package com.asta.mobile

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.*

class WidgetConfigActivity : Activity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setResult(RESULT_CANCELED)
    val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
    if (id == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return }
    val layout = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(32, 24, 32, 24)
    }
    layout.addView(TextView(this).apply { text = "ASTA widget view"; textSize = 20f })
    val group = RadioGroup(this)
    val choices = listOf("today" to "Today", "upcoming" to "Upcoming · next 7 days", "priority" to "High priority only")
    var selected = mode(this, id)
    for ((index, choice) in choices.withIndex()) {
      val radio = RadioButton(this).apply { this.id = index + 100; text = choice.second }
      group.addView(radio)
      if (choice.first == selected) group.check(radio.id)
    }
    group.setOnCheckedChangeListener { _, checked -> selected = choices.getOrNull(checked - 100)?.first ?: "today" }
    layout.addView(group)
    layout.addView(Button(this).apply {
      text = "Save widget"
      setOnClickListener {
        prefs(this@WidgetConfigActivity).edit().putString(id.toString(), selected).apply()
        AstaWidget.refresh(this@WidgetConfigActivity)
        setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id))
        finish()
      }
    })
    setContentView(layout)
  }
  companion object {
    private fun prefs(c: Context) = c.getSharedPreferences("asta-widget-views", Context.MODE_PRIVATE)
    fun mode(c: Context, id: Int) = prefs(c).getString(id.toString(), "today") ?: "today"
    fun remove(c: Context, id: Int) { prefs(c).edit().remove(id.toString()).apply() }
  }
}
