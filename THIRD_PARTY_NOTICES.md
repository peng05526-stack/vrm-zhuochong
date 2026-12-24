# Third-party notices

This project bundles the following open-source components:

- **three.js** — MIT License — https://github.com/mrdoob/three.js
- **@pixiv/three-vrm** — MIT License — https://github.com/pixiv/three-vrm
- **@pixiv/three-vrm-animation** — MIT License — https://github.com/pixiv/three-vrm
- **ZCOOL KuaiLe** — SIL Open Font License 1.1 — https://fonts.google.com/specimen/ZCOOL+KuaiLe
  - Bundled at `app/src/main/assets/ui/fonts/ZCOOLKuaiLe-Regular.ttf`; license at
    `app/src/main/assets/ui/fonts/OFL.txt`.
- **Test VRM models** (`samples/*.vrm`, also bundled at `app/src/main/assets/models/`)
  — user-provided / user-commissioned; the user has confirmed authorization to
  publish them in this repository as test assets. `akidi.vrm` is the default
  built-in model; `zhongjian-baimawei.vrm` is selectable in the app. See
  `samples/README.md` for source names.
- **VRMA animations** (`app/src/main/assets/vrm/animations/*.vrma`) — 29 clips:
  - 10 clips from **tk256ailab/vrm-viewer** (MIT License, Copyright (c) 2025
    TK256) — https://github.com/tk256ailab/vrm-viewer
    - The original `.vrma` files were patched to add
      `"specVersion": "1.0"` under `extensions.VRMC_vrm_animation` so that
      `@pixiv/three-vrm-animation` 3.3.0 accepts them.
    - The full MIT license text is included at
      `app/src/main/assets/vrm/animations/LICENSE-vrm-viewer.txt`.
  - 14 clips from **ekza-space/ekza-studio** (MIT) — the CC0 starter pack of
    **Quaternius' Universal Animation Library** (CC0-1.0) —
    https://github.com/ekza-space/ekza-studio
    - Files: `q_idle`, `q_walk`, `q_run`, `q_jog`, `q_jump_start`,
      `q_jump_loop`, `q_jump_land`, `q_dance`, `q_cast`, `q_hit`, `q_death`,
      `q_pistol`, `q_punch`, `q_sword`.
  - 5 clips from the **VRoid Project's free VRMA motion pack** (pixiv Inc.;
    free to use with credit; not open source) —
    https://vroid.com/en/news/6HozzBIV0KkcKf9dc1fZGW
    - Files: `vroid_greeting` (VRMA_02), `vroid_peace` (VRMA_03),
      `vroid_spin` (VRMA_05), `vroid_squat` (VRMA_07),
      `vroid_modelpose` (VRMA_06, used as the idle pose).
    - Credit: **Animation credits to pixiv Inc.'s VRoid Project**.
    - Terms: `app/src/main/assets/vrm/animations/LICENSE-vroid-motion-pack.txt`.

The sample VRM model used during testing (`AvatarSample_A.vrm`) is not
bundled in this repository; it came from the AIRI project's APK assets and is
only used as a local test model.
