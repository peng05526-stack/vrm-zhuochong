# 测试模型

本目录放两个用于本地测试的 VRM 0.x 模型，方便下载 APK 后直接验证悬浮、动作、挥剑和触屏跟随。

| 文件 | 原始文件名 | 建模师 | 文件内 VRM meta |
| --- | --- | --- | --- |
| `akidi.vrm` | `奇琪蒂-欢迎来到梦乐园-建模师xhs乌隐.vrm` | xhs乌隐 | `commercialUsage=Allow`，`allowedUser=ExplicitlyLicensedPerson` |
| `zhongjian-baimawei.vrm` | `重剑白马尾女-个人oc-建模师画加木木森鸽.vrm` | 画加木木森鸽 | `commercialUsage=Disallow`，`allowedUser=OnlyAuthor` |

## 版权说明

- 两个模型均来自用户提供的微信文件，**版权归原作者/委托方**。
- `zhongjian-baimawei.vrm` 的 VRM 元数据写着 `OnlyAuthor` / `Disallow`；公开仓库上传前请确认已获得作者或委托方的公开分发授权。如果授权不明确，建议把仓库改为私有，或从仓库移除该文件。
- 这两个文件只作为测试素材，不随 APK 打包；App 本身不内置任何角色模型。

## 使用方式

1. 把 `.vrm` 文件传到手机（例如 `Download/`）。
2. 打开 **VRM桌宠** → 桌宠页 →「选择 VRM 模型」→ 选文件。
3. 点「启动桌宠」，在桌面上看到角色后，可在「动作」页测试 29 个动作、随机动作和触屏跟随。

`zhongjian-baimawei.vrm` 带有独立剑网格（`tripo_mesh_7093258c`），执行「挥剑」动作时剑会从背上挂到右手；`akidi.vrm` 可用来测试普通模型加载与动作兼容性。
