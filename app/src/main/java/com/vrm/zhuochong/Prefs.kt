package com.vrm.zhuochong

import android.content.Context

object Prefs {
    private const val NAME = "vrm_pet"
    private const val KEY_MODEL = "model_path"
    private const val KEY_MODEL_NAME = "model_name"
    private const val KEY_SIZE = "size_dp"
    private const val KEY_X = "x"
    private const val KEY_Y = "y"
    private const val KEY_TOUCH_THROUGH = "touch_through"
    private const val KEY_AUTO_RANDOM = "auto_random"
    private const val KEY_TOUCH_FOLLOW = "touch_follow"

    private fun sp(ctx: Context) = ctx.getSharedPreferences(NAME, Context.MODE_PRIVATE)

    fun modelPath(ctx: Context): String? = sp(ctx).getString(KEY_MODEL, null)
    fun setModelPath(ctx: Context, path: String) {
        sp(ctx).edit().putString(KEY_MODEL, path).apply()
    }

    fun modelName(ctx: Context): String? = sp(ctx).getString(KEY_MODEL_NAME, null)
    fun setModelName(ctx: Context, name: String) {
        sp(ctx).edit().putString(KEY_MODEL_NAME, name).apply()
    }

    fun sizeDp(ctx: Context): Int = sp(ctx).getInt(KEY_SIZE, 220)
    fun setSizeDp(ctx: Context, value: Int) {
        sp(ctx).edit().putInt(KEY_SIZE, value).apply()
    }

    fun x(ctx: Context): Int = sp(ctx).getInt(KEY_X, 40)
    fun y(ctx: Context): Int = sp(ctx).getInt(KEY_Y, 300)
    fun setPosition(ctx: Context, x: Int, y: Int) {
        sp(ctx).edit().putInt(KEY_X, x).putInt(KEY_Y, y).apply()
    }

    fun touchThrough(ctx: Context): Boolean = sp(ctx).getBoolean(KEY_TOUCH_THROUGH, false)
    fun setTouchThrough(ctx: Context, value: Boolean) {
        sp(ctx).edit().putBoolean(KEY_TOUCH_THROUGH, value).apply()
    }

    fun autoRandom(ctx: Context): Boolean = sp(ctx).getBoolean(KEY_AUTO_RANDOM, true)
    fun setAutoRandom(ctx: Context, value: Boolean) {
        sp(ctx).edit().putBoolean(KEY_AUTO_RANDOM, value).apply()
    }

    fun touchFollow(ctx: Context): Boolean = sp(ctx).getBoolean(KEY_TOUCH_FOLLOW, true)
    fun setTouchFollow(ctx: Context, value: Boolean) {
        sp(ctx).edit().putBoolean(KEY_TOUCH_FOLLOW, value).apply()
    }
}

