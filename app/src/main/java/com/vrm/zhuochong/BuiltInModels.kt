package com.vrm.zhuochong

import android.content.Context
import java.io.File

/**
 * Bundled test models shipped in the APK. They are copied into app-private
 * storage on first use so the renderer can keep loading from a single file URL.
 */
object BuiltInModels {
    const val DEFAULT_ID = "akidi"

    data class Model(val id: String, val assetPath: String, val displayName: String)

    val models = listOf(
        Model("akidi", "models/akidi.vrm", "奇琪蒂 · akidi.vrm"),
        Model("zhongjian", "models/zhongjian-baimawei.vrm", "重剑白马尾女 · zhongjian-baimawei.vrm"),
    )

    @Synchronized
    fun ensureDefault(ctx: Context) {
        val current = Prefs.modelPath(ctx)
        if (current != null && File(current).exists()) return
        install(ctx, DEFAULT_ID)
    }

    @Synchronized
    fun install(ctx: Context, id: String): Boolean {
        val model = models.firstOrNull { it.id == id } ?: return false
        val dir = File(ctx.filesDir, "models").apply { mkdirs() }
        val out = File(dir, "${model.id}.vrm")
        if (!out.exists() || out.length() == 0L) {
            try {
                ctx.assets.open(model.assetPath).use { input ->
                    out.outputStream().use { output -> input.copyTo(output) }
                }
            } catch (e: Exception) {
                return false
            }
        }
        Prefs.setModelPath(ctx, out.absolutePath)
        Prefs.setModelName(ctx, model.displayName)
        return true
    }
}
