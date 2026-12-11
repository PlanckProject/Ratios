package org.planckproject.ratios

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.media.ExifInterface
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.view.TextureView
import android.view.View
import android.view.ViewGroup
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManager
import com.facebook.react.uimanager.annotations.ReactProp
import com.facebook.react.uimanager.util.ReactFindViewUtil
import kotlin.math.roundToInt

class RatiosMediaPackage : ReactPackage {
  override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
    listOf(RatiosMediaLinks(context))

  override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
    listOf(RatiosVideoMirrorManager())
}

private class RatiosMediaLinks(private val context: ReactApplicationContext) :
  ReactContextBaseJavaModule(context) {
  override fun getName() = "RatiosMediaLinks"

  @ReactMethod
  fun link(uriString: String, isVideo: Boolean, promise: Promise) {
    try {
      val uri = Uri.parse(uriString)
      require(uri.scheme == "content") { "The media provider did not return a link." }
      val resolver = context.contentResolver
      resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
      val metadata = Arguments.createMap()
      if (isVideo) {
        MediaMetadataRetriever().use { reader ->
          reader.setDataSource(context, uri)
          val rotated = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)
            ?.toIntOrNull() in listOf(90, 270)
          val width = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull()
          val height = reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull()
          putDimensions(metadata, width, height, rotated)
          reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toDoubleOrNull()
            ?.let { metadata.putDouble("durationMs", it) }
        }
      } else {
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
        val rotated = if (options.outMimeType == "image/jpeg") {
          runCatching {
            resolver.openInputStream(uri)?.use {
              ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)
            } in ExifInterface.ORIENTATION_TRANSPOSE..ExifInterface.ORIENTATION_ROTATE_270
          }.getOrDefault(false)
        } else {
          false
        }
        putDimensions(metadata, options.outWidth, options.outHeight, rotated)
      }
      promise.resolve(metadata)
    } catch (error: Exception) {
      promise.reject("E_MEDIA_LINK", error.message ?: "Unable to link this media.", error)
    }
  }

  private fun putDimensions(metadata: WritableMap, width: Int?, height: Int?, rotated: Boolean) {
    if (width != null && height != null && width > 0 && height > 0) {
      metadata.putInt("width", if (rotated) height else width)
      metadata.putInt("height", if (rotated) width else height)
    }
  }
}

private class RatiosVideoMirrorManager : SimpleViewManager<RatiosVideoMirror>() {
  override fun getName() = "RatiosVideoMirror"

  override fun createViewInstance(context: ThemedReactContext) = RatiosVideoMirror(context)

  @ReactProp(name = "sourceId")
  fun setSourceId(view: RatiosVideoMirror, sourceId: String?) {
    view.sourceId = sourceId
  }
}

private class RatiosVideoMirror(context: Context) : View(context) {
  var sourceId: String? = null
    set(value) {
      if (field == value) return
      field = value
      frame = null
      scheduleFrame()
    }

  private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
  private val destination = RectF()
  private var frame: Bitmap? = null
  private val update = Runnable { invalidate() }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    scheduleFrame()
  }

  override fun onDetachedFromWindow() {
    removeCallbacks(update)
    frame = null
    super.onDetachedFromWindow()
  }

  override fun onDraw(canvas: Canvas) {
    val host = sourceId?.let { ReactFindViewUtil.findView(rootView, it) }
    val texture = host?.let(::findTexture)
    if (host != null && texture != null && texture.isAvailable &&
      host.width > 0 && host.height > 0 && texture.width > 0 && texture.height > 0) {
      val scale = minOf(1f, 640f / maxOf(texture.width, texture.height))
      val frameWidth = (texture.width * scale).roundToInt().coerceAtLeast(1)
      val frameHeight = (texture.height * scale).roundToInt().coerceAtLeast(1)
      var bitmap = frame
      if (bitmap == null || bitmap.width != frameWidth || bitmap.height != frameHeight) {
        bitmap = Bitmap.createBitmap(frameWidth, frameHeight, Bitmap.Config.ARGB_8888)
        frame = bitmap
      }
      bitmap.eraseColor(Color.TRANSPARENT)
      texture.getBitmap(bitmap)

      var left = 0f
      var top = 0f
      var child: View = texture
      while (child !== host) {
        left += child.x
        top += child.y
        child = child.parent as View
      }
      val scaleX = width.toFloat() / host.width
      val scaleY = height.toFloat() / host.height
      destination.set(left * scaleX, top * scaleY, (left + texture.width) * scaleX, (top + texture.height) * scaleY)
      canvas.drawBitmap(bitmap, null, destination, paint)
    }
    if (sourceId != null) postDelayed(update, 42)
  }

  private fun scheduleFrame() {
    removeCallbacks(update)
    invalidate()
  }

  private fun findTexture(view: View): TextureView? {
    if (view is TextureView) return view
    if (view is ViewGroup) {
      for (index in 0 until view.childCount) {
        findTexture(view.getChildAt(index))?.let { return it }
      }
    }
    return null
  }
}
