package com.asta.mobile

import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import android.appwidget.AppWidgetManager

class WidgetTaskList : RemoteViewsService() {
  override fun onGetViewFactory(intent: Intent): RemoteViewsFactory =
    Factory(intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID))
  inner class Factory(private val widgetId: Int) : RemoteViewsFactory {
    private var tasks = emptyList<WidgetTask>()
    private var overdue = 0
    override fun onCreate() { onDataSetChanged() }
    override fun onDataSetChanged() {
      tasks = WidgetStore.load(this@WidgetTaskList, WidgetConfigActivity.mode(this@WidgetTaskList, widgetId)).tasks
      val today = WidgetStore.today()
      overdue = tasks.count { !it.done && it.date != null && it.date < today }
    }
    override fun onDestroy() { tasks = emptyList() }
    override fun getCount() = tasks.size + if (overdue > 0) 1 else 0
    override fun getViewAt(position: Int): RemoteViews {
      if (overdue > 0 && position == 0) {
        return RemoteViews(packageName, R.layout.widget_overdue_header).apply {
          setTextViewText(R.id.widget_overdue_label, "Overdue · $overdue")
        }
      }
      val views = RemoteViews(packageName, R.layout.widget_list_row)
      val task = tasks.getOrNull(position - if (overdue > 0) 1 else 0) ?: return views
      WidgetRows.bind(this@WidgetTaskList, views, task, R.id.widget_title, R.id.widget_detail, R.id.widget_check, R.id.widget_dot)
      views.setOnClickFillInIntent(R.id.widget_list_row,
        Intent().setData(Uri.parse("asta-widget://open/" + Uri.encode(task.id))))
      views.setOnClickFillInIntent(R.id.widget_check,
        Intent().setData(Uri.parse("asta-widget://toggle/" + Uri.encode(task.id))))
      return views
    }
    override fun getLoadingView(): RemoteViews? = null
    override fun getViewTypeCount() = 2
    override fun getItemId(position: Int) = position.toLong()
    override fun hasStableIds() = false
  }
}
