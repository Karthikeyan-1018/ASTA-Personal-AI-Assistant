package com.asta.mobile

import android.app.Application
import android.util.Log
import java.io.File
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {
  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList = PackageList(this).packages.apply { add(AstaMobilePackage()) },
      useDevSupport = false,
    )
  }

  override fun onCreate() {
    super.onCreate()
    migrateExpoSqliteDatabase()
    loadReactNative(this)
  }

  /** Move the prior Expo SQLite database into Android's standard databases folder once. */
  private fun migrateExpoSqliteDatabase() {
    val databaseName = "asta-mobile.db"
    val legacyDirectory = File(filesDir, "SQLite")
    val legacyDatabase = File(legacyDirectory, databaseName)
    val currentDatabase = getDatabasePath(databaseName)
    if (!legacyDatabase.isFile || currentDatabase.exists()) return

    val destinationDirectory = currentDatabase.parentFile ?: return
    if (!destinationDirectory.exists() && !destinationDirectory.mkdirs()) {
      Log.e("ASTA", "Could not create the database directory for the mobile database migration")
      return
    }

    val temporaryDatabase = File(destinationDirectory, "$databaseName.migrating")
    try {
      File(legacyDirectory, "$databaseName-wal").takeIf { it.isFile }?.copyTo(
        File(destinationDirectory, "$databaseName-wal"),
        overwrite = true,
      )
      legacyDatabase.copyTo(temporaryDatabase, overwrite = true)
      if (!temporaryDatabase.renameTo(currentDatabase)) {
        throw IllegalStateException("Could not finish the local database migration")
      }
      Log.i("ASTA", "Migrated the existing local task database to the native SQLite location")
    } catch (error: Exception) {
      Log.e("ASTA", "Could not migrate the existing local task database", error)
      temporaryDatabase.delete()
      currentDatabase.delete()
      File(destinationDirectory, "$databaseName-wal").delete()
    }
  }
}
