package com.asta.mobile

import android.content.Intent
import android.content.ComponentName
import android.appwidget.AppWidgetManager
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import org.json.JSONObject

@Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
class AstaMobilePackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(AstaMobileModule(reactContext))
  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

class AstaMobileModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "AstaMobile"
  @ReactMethod fun focusState(promise: Promise) {
    try {
      val state = FocusService.read(context)
      if (state != null && state.optLong("end") > 0 && state.getLong("end") <= System.currentTimeMillis())
        FocusService.finish(context, state)
      val result = Arguments.createMap()
      result.putString("state", FocusService.read(context)?.toString())
      result.putString("pending", FocusService.pending(context).toString())
      promise.resolve(result)
    } catch (e: Exception) { promise.reject("focus", e) }
  }
  @ReactMethod fun focusStart(json: String, promise: Promise) {
    val previous = FocusService.read(context)
    try {
      FocusService.save(context, JSONObject(json))
      val intent = Intent(context, FocusService::class.java)
      if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
      promise.resolve(true)
    } catch (e: Exception) {
      FocusService.save(context, previous)
      promise.reject("focus", e)
    }
  }
  @ReactMethod fun focusStop(json: String?, promise: Promise) {
    try {
      FocusService.save(context, json?.let { JSONObject(it) })
      context.stopService(Intent(context, FocusService::class.java))
      promise.resolve(true)
    } catch (e: Exception) { promise.reject("focus", e) }
  }
  @ReactMethod fun focusAck(id: String) { FocusService.acknowledge(context, id) }
  @ReactMethod fun setPlannerAlarms(json: String, promise: Promise) {
    try { PlannerAlarms.replace(context, org.json.JSONArray(json)); promise.resolve(true) }
    catch (e: Exception) { promise.reject("alarms", e) }
  }
  @ReactMethod fun exactAlarmsAvailable(promise: Promise) { promise.resolve(PlannerAlarms.exactAvailable(context)) }
  @ReactMethod fun testPlannerNotification(promise: Promise) {
    try { promise.resolve(PlannerAlarms.test(context)) }
    catch (e: Exception) { promise.reject("notification", e) }
  }
  @ReactMethod fun refreshWidget() { AstaWidget.refresh(context) }
  @ReactMethod fun setWidgetSignedIn(signedIn: Boolean) {
    context.getSharedPreferences("asta-widget", android.content.Context.MODE_PRIVATE).edit().putBoolean("signedIn", signedIn).apply()
    AstaWidget.refresh(context)
  }
  @ReactMethod fun requestHomeWidget(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT < 26) { promise.resolve(false); return }
      val manager = AppWidgetManager.getInstance(context)
      if (!manager.isRequestPinAppWidgetSupported) { promise.resolve(false); return }
      promise.resolve(manager.requestPinAppWidget(ComponentName(context, AstaWidget::class.java), null, null))
    } catch (e: Exception) { promise.reject("widget", e) }
  }
  @ReactMethod fun calendarList(promise: Promise) {
    try { promise.resolve(DeviceCalendar.calendars(context).toString()) }
    catch (e: Exception) { promise.reject("calendar", e) }
  }
  @ReactMethod fun calendarEvents(calendarId: String, promise: Promise) {
    try { promise.resolve(DeviceCalendar.events(context, calendarId).toString()) }
    catch (e: Exception) { promise.reject("calendar", e) }
  }
  @ReactMethod fun calendarExport(calendarId: String, previousId: String?, taskId: String, title: String,
    start: Double, end: Double, promise: Promise) {
    try { promise.resolve(DeviceCalendar.export(context, calendarId, previousId, taskId, title, start.toLong(), end.toLong())) }
    catch (e: Exception) { promise.reject("calendar", e) }
  }
}
