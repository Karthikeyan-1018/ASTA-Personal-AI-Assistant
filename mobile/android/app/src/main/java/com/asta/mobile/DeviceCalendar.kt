package com.asta.mobile

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.provider.CalendarContract
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar
import java.util.TimeZone

object DeviceCalendar {
  fun calendars(c: Context): JSONArray {
    val result = JSONArray()
    val fields = arrayOf(CalendarContract.Calendars._ID, CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
      CalendarContract.Calendars.ACCOUNT_NAME, CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL)
    c.contentResolver.query(CalendarContract.Calendars.CONTENT_URI, fields,
      CalendarContract.Calendars.VISIBLE + " = 1", null, null)?.use { cursor ->
      while (cursor.moveToNext()) result.put(JSONObject()
        .put("id", cursor.getString(0)).put("name", cursor.getString(1) ?: "Calendar")
        .put("account", cursor.getString(2) ?: "")
        .put("writable", cursor.getInt(3) >= CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR))
    }
    return result
  }
  fun events(c: Context, calendarId: String): JSONArray {
    val start = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, -30) }.timeInMillis
    val end = Calendar.getInstance().apply { add(Calendar.DAY_OF_YEAR, 180) }.timeInMillis
    val uri = CalendarContract.Instances.CONTENT_URI.buildUpon()
      .also { ContentUris.appendId(it, start); ContentUris.appendId(it, end) }.build()
    val fields = arrayOf(CalendarContract.Instances.EVENT_ID, CalendarContract.Instances.TITLE,
      CalendarContract.Instances.BEGIN, CalendarContract.Instances.END, CalendarContract.Instances.ALL_DAY,
      CalendarContract.Events.RRULE)
    val result = JSONArray()
    c.contentResolver.query(uri, fields, CalendarContract.Instances.CALENDAR_ID + " = ?",
      arrayOf(calendarId), null)?.use { cursor ->
      while (cursor.moveToNext()) {
        var begin = cursor.getLong(2)
        var finish = cursor.getLong(3)
        if (cursor.getInt(4) != 0) {
          fun localDay(value: Long): Long {
            val utc = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply { timeInMillis = value }
            return Calendar.getInstance().apply {
              clear(); set(utc.get(Calendar.YEAR), utc.get(Calendar.MONTH), utc.get(Calendar.DAY_OF_MONTH))
            }.timeInMillis
          }
          begin = localDay(begin); finish = localDay(finish)
        }
        result.put(JSONObject().put("eventId", cursor.getString(0)).put("title", cursor.getString(1) ?: "Calendar event")
          .put("start", begin).put("end", maxOf(begin + 60000, finish))
          .put("instance", if (cursor.getString(5).isNullOrEmpty()) "" else begin.toString()))
      }
    }
    return result
  }
  fun export(c: Context, calendarId: String, previousId: String?, taskId: String, title: String, start: Long, end: Long): String {
    val resolver = c.contentResolver
    val marker = "asta://task/" + Uri.encode(taskId)
    var eventId = previousId?.toLongOrNull()
    if (eventId != null) {
      val exists = resolver.query(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eventId),
        arrayOf(CalendarContract.Events.CALENDAR_ID), null, null, null)?.use {
        it.moveToFirst() && it.getString(0) == calendarId
      } ?: false
      if (!exists) eventId = null
    }
    if (eventId == null) {
      resolver.query(CalendarContract.Events.CONTENT_URI, arrayOf(CalendarContract.Events._ID),
        CalendarContract.Events.CALENDAR_ID + " = ? AND " + CalendarContract.Events.CUSTOM_APP_URI + " = ?",
        arrayOf(calendarId, marker), null)?.use { if (it.moveToFirst()) eventId = it.getLong(0) }
    }
    val values = ContentValues().apply {
      put(CalendarContract.Events.CALENDAR_ID, calendarId.toLong())
      put(CalendarContract.Events.TITLE, title)
      put(CalendarContract.Events.DTSTART, start)
      put(CalendarContract.Events.DTEND, end)
      put(CalendarContract.Events.EVENT_TIMEZONE, TimeZone.getDefault().id)
      put(CalendarContract.Events.CUSTOM_APP_PACKAGE, c.packageName)
      put(CalendarContract.Events.CUSTOM_APP_URI, marker)
    }
    if (eventId != null) {
      resolver.update(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eventId!!), values, null, null)
      return eventId.toString()
    }
    val uri = resolver.insert(CalendarContract.Events.CONTENT_URI, values) ?: throw IllegalStateException("Calendar did not create the event")
    return ContentUris.parseId(uri).toString()
  }
}
