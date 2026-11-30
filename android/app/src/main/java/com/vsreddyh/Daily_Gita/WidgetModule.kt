package com.vsreddyh.Daily_Gita

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Build
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.ReactPackage
import com.facebook.react.uimanager.ViewManager

class WidgetModule(reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "DailyGitaWidget"

  @ReactMethod
  fun updateWidget(shloka: String, reference: String, chapter: Int, verse: Int, promise: Promise) {
    try {
      GitaWidgetProvider.saveVerse(
        reactApplicationContext,
        GitaWidgetProvider.Companion.WidgetVerse(shloka, reference, chapter, verse)
      )
      GitaWidgetProvider.updateAllWidgets(reactApplicationContext)
      promise.resolve(null)
    } catch (e: Exception) {
      promise.reject("WIDGET_ERROR", e.message, e)
    }
  }

  @ReactMethod
  fun requestPin(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
        promise.resolve(false)
        return
      }
      val manager = reactApplicationContext.getSystemService(
        AppWidgetManager::class.java
      ) ?: run {
        promise.resolve(false)
        return
      }
      if (!manager.isRequestPinAppWidgetSupported) {
        promise.resolve(false)
        return
      }
      val provider = ComponentName(
        reactApplicationContext, GitaWidgetProvider::class.java
      )
      manager.requestPinAppWidget(provider, null, null)
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject("WIDGET_PIN_ERROR", e.message, e)
    }
  }

  /**
   * Installer (store) package that installed this app, e.g.
   * "com.android.vending" for Google Play, null when the platform reports
   * none (typical adb sideload). REJECTS on lookup failure — callers must
   * not treat a failed lookup as sideload.
   */
  @ReactMethod
  fun getInstallerPackage(promise: Promise) {
    try {
      val pm = reactApplicationContext.packageManager
      val pkg = reactApplicationContext.packageName
      val installer: String? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          pm.getInstallSourceInfo(pkg).installingPackageName
        } else {
          @Suppress("DEPRECATION")
          pm.getInstallerPackageName(pkg)
        }
      promise.resolve(installer)
    } catch (e: Exception) {
      promise.reject("INSTALLER_LOOKUP_FAILED", e.message, e)
    }
  }

  /**
   * Primary CPU ABI of this device (e.g. "arm64-v8a"), used to pick the
   * matching per-ABI update APK. Resolves null when unknown.
   */
  @ReactMethod
  fun getPrimaryAbi(promise: Promise) {
    try {
      promise.resolve(Build.SUPPORTED_ABIS.firstOrNull())
    } catch (e: Exception) {
      promise.reject("ABI_LOOKUP_FAILED", e.message, e)
    }
  }
}

class WidgetPackage : ReactPackage {
  override fun createNativeModules(
    reactContext: ReactApplicationContext
  ): List<NativeModule> = listOf(WidgetModule(reactContext))

  override fun createViewManagers(
    reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> = emptyList()
}
