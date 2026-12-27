package expo.modules.amivavoices

import android.speech.tts.TextToSpeech
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * The speech voices that are really on the phone: installed, and not needing the internet.
 * Android lists voices whose data is not downloaded (feature "notInstalled"), and Google's engine
 * then reads them from its server; Amiva never reads health data that way.
 */
class AmivaVoicesModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AmivaVoices")

    AsyncFunction("localVoices") { promise: Promise ->
      val context = appContext.reactContext ?: run {
        promise.resolve(emptyList<Map<String, Any>>())
        return@AsyncFunction
      }
      var tts: TextToSpeech? = null
      tts = TextToSpeech(context) { status ->
        val engine = tts
        if (status != TextToSpeech.SUCCESS || engine == null) {
          promise.resolve(emptyList<Map<String, Any>>())
        } else {
          val list = (engine.voices ?: emptySet()).filter { v ->
            !v.isNetworkConnectionRequired &&
              !v.features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)
          }.map { v ->
            mapOf(
              "identifier" to v.name,
              "name" to v.name,
              "language" to v.locale.toLanguageTag(),
              "quality" to (if (v.quality >= 400) "Enhanced" else "Default")
            )
          }
          promise.resolve(list)
        }
        engine?.shutdown()
      }
    }
  }
}
