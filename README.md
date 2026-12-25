# VRM桌宠

把喜欢的 VRM 角色放到安卓桌面上：透明无边框悬浮、可拖拽、点击穿透、32 个预设动作、自动随机、触屏跟随、挥剑；倒地后可左右滚、正常起身。

- **包名**：`com.vrm.zhuochong`
- **显示名**：VRM桌宠
- **平台**：Android 8.0+（minSdk 26），arm64-v8a
- **许可**：MIT（代码）；动作/字体/测试模型见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 [samples/README.md](samples/README.md)
- **下载**：[GitHub Releases](https://github.com/peng05526-stack/vrm-zhuochong/releases)（测试版 APK 在 `dist/` 与 Release 附件）

![桌宠页](docs/screenshots/ui-phone-home.png)
![动作页](docs/screenshots/ui-actions.png)
![设置页](docs/screenshots/ui-settings.png)

## 功能

- **透明悬浮**：`TYPE_APPLICATION_OVERLAY` + 透明 WebView，VRM 直接显示在桌面和其他 app 上。
- **本地 VRM**：系统文件选择器导入 `.vrm`，只保存在本机。
- **拖拽与穿透**：拖动悬浮窗调整位置；通知栏/主界面开关切换点击穿透。
- **32 个动作**：10 个 MIT + 17 个 CC0（14 个 UAL1 + 1 个 UAL2 起身 + 2 个基于 UAL2 躺姿的左右滚）+ 5 个 VRoid 免费包（需署名）。
  - 待机：VRoid `Model pose`（叉腰）。
  - 挥剑：把模型自带的剑网格（`tripo_mesh_7093258c`）临时挂到右手，动作结束挂回。
  - 倒地后不再硬切回站立，而是停在躺姿；接着可点「躺下左滚」「躺下右滚」「躺下起身」。
  - 「躺下起身」来自 Quaternius UAL2（CC0）的 `LayToIdle`：先坐起、再蹲起、最后站好，结束后回到叉腰待机。
  - 站立时点躺下左/右滚或起身，会先自动播放「倒地」，结束后接着做所选动作；在倒地过程中点会排队等待。
  - 躺下左/右滚是完整 360° 侧滚一圈（以 UAL2 的躺姿为底，加绕身体长轴的滚转和轻微抬身，避免穿地）。
- **自动随机**：空闲时每 3–7 秒随机一个动作，循环动作约 6 秒后回待机，不连续重复；倒地/躺姿滚/起身是手动动作，不参与随机，避免随机时一直躺在地上。
- **触屏跟随**：手指在悬浮窗内按下/拖动时，头、颈、眼跟随。
- **平滑切换**：动作间 0.6s crossfade，回待机 0.8s。
- **省电渲染（v0.2.3）**：
  - 不再用 60/120Hz 的 `requestAnimationFrame` 常驻渲染。动作 / 触屏跟随 / crossfade 期间 30fps；**待机、倒地定格、滚动完定格时完全停渲染（0fps）**，只保留最后一帧；有动作、触屏跟随或自动随机时才唤醒。
  - 自动随机不靠常驻循环：停住时用一个轻量 `wakeTimer` 等到随机时刻再唤醒，做完动作回到待机后再次停渲染；关闭自动随机后，静止时完全不渲染。
  - 原生 `OverlayService` 通过 `BroadcastReceiver`（`ACTION_SCREEN_OFF / ACTION_SCREEN_ON / ACTION_USER_PRESENT`）加 `DisplayManager.DisplayListener` 双重检测屏幕状态，页面加载后强制按 `PowerManager.isInteractive` 同步一次；息屏 `setPaused(true)` 停掉所有 JS 渲染定时器，亮屏 `setPaused(false)` 重新唤醒。
  - **划掉最近任务 / 清后台即停止**：`AndroidManifest` 的 `OverlayService` 设置 `android:stopWithTask="true"`，并实现 `onTaskRemoved()` → `stopSelf()`；清后台会移除悬浮窗、销毁 WebView，不在后台继续占 CPU。
  - 关闭 WebGL MSAA（`antialias: false`），`powerPreference: 'low-power'`，DPR 上限从 2 降到 1.5（按 3x 屏计算像素数约降到 56%）。
  - 低帧率下把动画/发丝物理按 30Hz 子步进，避免低帧时头发抖动/穿模。
  - 自动随机开着会周期性触发动作（30fps）；想更省电，可在「桌宠」页关掉自动随机，或缩小桌宠尺寸。
- **手绘插画风 UI**：奶油底、暖橙、鹅黄、豆绿、深棕；ZCOOL KuaiLe 标题字体；手绘 SVG 图标；纸纹背景；盖章回弹按钮。

## 安装

直接安装 `dist/vrm-zhuochong-debug.apk`（debug 签名，适合测试）：

```powershell
adb install -r dist/vrm-zhuochong-debug.apk
adb shell appops set com.vrm.zhuochong SYSTEM_ALERT_WINDOW allow
adb shell pm grant com.vrm.zhuochong android.permission.POST_NOTIFICATIONS
```

首次打开：授权悬浮窗 → 选择 VRM 模型 → 启动桌宠。应用需要较新的 Android System WebView（建议 Chrome/WebView 119+；旧版 WebView 可能缺少现代 JS 接口）。

## 从源码构建

环境：JDK 17、Android SDK 35、Node.js 18+。

```powershell
# 1. 构建前端渲染 bundle（three-vrm）
cd web
npm install
npm run build

# 2. 构建 APK
cd ..
.\gradlew.bat assembleDebug
```

APK 输出：`app/build/outputs/apk/debug/app-debug.apk`。

- Android 侧：Kotlin，Gradle 8.9 + AGP 8.5.2，`compileSdk 35`。
- 渲染：WebView + three.js 0.170 + `@pixiv/three-vrm` 3.3.0 + `@pixiv/three-vrm-animation` 3.3.0。
- 前端资源：`app/src/main/assets/vrm/`（渲染页）、`app/src/main/assets/ui/`（控制台 UI）、`app/src/main/assets/vrm/animations/`（VRMA 动作）。
- 控制台 UI：`MainActivity` 用 WebView 加载 `assets/ui/index.html`，通过 `Android` JS Bridge 调用原生。

## 测试模型

`samples/` 里有两个 VRM 0.x 测试模型，同时也内置在 APK 中：

- `samples/akidi.vrm`（奇琪蒂，来源：建模师 xhs乌隐）
- `samples/zhongjian-baimawei.vrm`（重剑白马尾女，来源：建模师画加木木森鸽）

首次启动会默认加载 `akidi.vrm`，在「桌宠」页的「我的 VRM 模型」卡片里可以一键切换两个内置测试模型，也可以点「选择 VRM 模型」换本地文件。用法与授权说明见 [samples/README.md](samples/README.md)。两个模型均由用户提供；`zhongjian-baimawei.vrm` 为用户自约稿，已确认授权作为本仓库测试素材公开。

## 目录

```
app/                    Android 工程
  src/main/assets/ui/   手绘控制台 UI（桌宠/动作/设置）
  src/main/assets/vrm/  three-vrm 渲染页 + 32 个 VRMA
  src/main/java/com/vrm/zhuochong/  Kotlin 源码
  src/main/.../OverlayService.kt    前台悬浮窗服务
web/                    three-vrm bundle 源码
samples/                测试 VRM
docs/screenshots/       截图
dist/                   测试 APK
```

## 已知限制

- 悬浮窗是矩形窗口，透明区域也会拦截触摸；需要点击穿透时从通知栏或主界面开关切换。
- 触屏跟随只覆盖悬浮窗矩形范围，窗外触摸不会触发。
- 没有 AI 对话、口型同步、手动表情控制；动作是 VRMA 预设。
- 动作按各自许可证使用；测试模型为用户提供/自约稿，已确认授权用于本仓库。

## 致谢

- [three.js](https://github.com/mrdoob/three.js)（MIT）
- [@pixiv/three-vrm](https://github.com/pixiv/three-vrm)（MIT）
- [tk256ailab/vrm-viewer](https://github.com/tk256ailab/vrm-viewer)（MIT，10 个 VRMA）
- [ekza-space/ekza-studio](https://github.com/ekza-space/ekza-studio)（MIT；Quaternius Universal Animation Library 14 个 VRMA，CC0）
- [VRoid Project](https://vroid.com/)（5 个免费 VRMA，需署名：Animation credits to pixiv Inc.'s VRoid Project）
- [ZCOOL KuaiLe](https://fonts.google.com/specimen/ZCOOL+KuaiLe)（OFL）

