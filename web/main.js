import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm'
import { VRMAnimationLoaderPlugin, createVRMAnimationClip } from '@pixiv/three-vrm-animation'

const canvas = document.getElementById('canvas')
const renderer = new THREE.WebGLRenderer({
  canvas,
  alpha: true,
  antialias: false,
  premultipliedAlpha: false,
  powerPreference: 'low-power',
})
// Power saving: the pet is small on screen, so 2x DPR + MSAA was pure waste.
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
renderer.setSize(window.innerWidth, window.innerHeight, false)
renderer.setClearColor(0x000000, 0)
renderer.outputColorSpace = THREE.SRGBColorSpace

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.1, 50)
camera.position.set(0, 1.0, 3.2)
camera.lookAt(0, 0.9, 0)

scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 2.0))
const keyLight = new THREE.DirectionalLight(0xffffff, 2.0)
keyLight.position.set(1, 2, 3)
scene.add(keyLight)

// Power saving loop: 30 fps only while an action / crossfade / look-at is active.
// When idle, finished, or holding a pose: freeze the frame completely (0 renders)
// and wake only on touch/action/auto-random. Screen-off pauses everything.
let activeUntil = 0
let paused = false
let sleeping = false
let renderTimer = 0
let wakeTimer = 0
let inTick = false
let lastTickAt = performance.now()
let renderCount = 0
const ACTION_FPS = 30
const IDLE_FPS = 0
const HOLD_FPS = 0
let vrm = null
let mixer = null
let currentAction = null
let currentActionId = IDLE_ID
const clips = new Map()
let swordOriginal = null
let swordRigid = null
let swordAttached = false

// 32 VRMA actions:
// - 11 from tk256ailab/vrm-viewer (MIT)
// - 14 from ekza-space/ekza-studio (Quaternius Universal Animation Library, CC0)
// - 1 get-up clip (LayToIdle) from Quaternius Universal Animation Library 2 (CC0)
// - 2 lying left/right log-roll clips built from that CC0 UAL2 lying pose + rigid roll
// - 4 from VRoid Project's free VRMA motion pack (credit: pixiv Inc.'s VRoid Project)
// See animations/LICENSE-vrm-viewer.txt and LICENSE-vroid-motion-pack.txt.
// q_death / q_lie_roll_left / q_lie_roll_right end lying (hold last frame);
// q_lie_getup starts lying and returns to standing.
const IDLE_ID = 'vroid_modelpose'
const ANIMATIONS = [
  { id: 'vroid_modelpose', name: '待机（叉腰）', file: 'vroid_modelpose.vrma', loop: true },
  { id: 'goodbye', name: '挥手', file: 'Goodbye.vrma', loop: false },
  { id: 'clapping', name: '鼓掌', file: 'Clapping.vrma', loop: false },
  { id: 'jump', name: '跳一下', file: 'Jump.vrma', loop: false },
  { id: 'lookaround', name: '左右看', file: 'LookAround.vrma', loop: false },
  { id: 'thinking', name: '思考', file: 'Thinking.vrma', loop: false },
  { id: 'angry', name: '生气', file: 'Angry.vrma', loop: false },
  { id: 'blush', name: '脸红', file: 'Blush.vrma', loop: false },
  { id: 'sad', name: '难过', file: 'Sad.vrma', loop: false },
  { id: 'sleepy', name: '困了', file: 'Sleepy.vrma', loop: false },
  { id: 'surprised', name: '惊讶', file: 'Surprised.vrma', loop: false },
  { id: 'q_idle', name: '站立', file: 'q_idle.vrma', loop: true },
  { id: 'q_walk', name: '走路', file: 'q_walk.vrma', loop: true },
  { id: 'q_run', name: '跑步', file: 'q_run.vrma', loop: true },
  { id: 'q_jog', name: '慢跑', file: 'q_jog.vrma', loop: true },
  { id: 'q_jump_start', name: '起跳', file: 'q_jump_start.vrma', loop: false },
  { id: 'q_jump_loop', name: '滞空', file: 'q_jump_loop.vrma', loop: true },
  { id: 'q_jump_land', name: '落地', file: 'q_jump_land.vrma', loop: false },
  { id: 'q_dance', name: '跳舞', file: 'q_dance.vrma', loop: true },
  { id: 'q_cast', name: '施法', file: 'q_cast.vrma', loop: false },
  { id: 'q_hit', name: '受击', file: 'q_hit.vrma', loop: false },
  { id: 'q_death', name: '倒地', file: 'q_death.vrma', loop: false, endsLying: true },
  { id: 'q_lie_roll_left', name: '躺下左滚', file: 'q_lie_roll_left.vrma', loop: false, requiresLying: true, endsLying: true },
  { id: 'q_lie_roll_right', name: '躺下右滚', file: 'q_lie_roll_right.vrma', loop: false, requiresLying: true, endsLying: true },
  { id: 'q_lie_getup', name: '躺下起身', file: 'q_lie_getup.vrma', loop: false, requiresLying: true, endsLying: false },
  { id: 'q_pistol', name: '开枪', file: 'q_pistol.vrma', loop: false },
  { id: 'q_punch', name: '出拳', file: 'q_punch.vrma', loop: false },
  { id: 'q_sword', name: '挥剑', file: 'q_sword.vrma', loop: false },
  { id: 'vroid_greeting', name: '打招呼', file: 'vroid_greeting.vrma', loop: false },
  { id: 'vroid_peace', name: '比耶', file: 'vroid_peace.vrma', loop: false },
  { id: 'vroid_spin', name: '转圈', file: 'vroid_spin.vrma', loop: false },
  { id: 'vroid_squat', name: '蹲下', file: 'vroid_squat.vrma', loop: false },
]

const params = new URLSearchParams(location.search)
let autoRandom = params.get('autoRandom') !== '0'
let touchFollow = params.get('touchFollow') !== '0'
let nextRandomAt = performance.now() + 3000 + Math.random() * 4000
let autoReturnAt = 0
let lastRandomId = ''
let isLying = false
let pendingActionId = null
const CROSSFADE = 0.6
const RETURN_CROSSFADE = 0.8
let lookUntil = 0
let lookNx = 0.5
let lookNy = 0.5
const lookTargetObject = new THREE.Object3D()
scene.add(lookTargetObject)

const loader = new GLTFLoader()
loader.register((parser) => new VRMLoaderPlugin(parser))
loader.register((parser) => new VRMAnimationLoaderPlugin(parser))

loader.load(
  'https://appassets.androidplatform.net/files/models/current.vrm',
  (gltf) => {
    vrm = gltf.userData.vrm
    if (!vrm) {
      showError('不是有效的 VRM 模型')
      return
    }
    VRMUtils.removeUnnecessaryVertices(gltf.scene)
    VRMUtils.combineSkeletons(gltf.scene)
    VRMUtils.rotateVRM0(vrm)
    vrm.scene.traverse((obj) => {
      obj.frustumCulled = false
    })
    scene.add(vrm.scene)

    mixer = new THREE.AnimationMixer(vrm.scene)
    mixer.addEventListener('finished', (event) => {
      if (event.action !== currentAction) return
      const anim = ANIMATIONS.find((item) => item.id === currentActionId)
      if (!anim || anim.loop) return
      console.log('finished:', currentActionId, 'endsLying:', !!anim.endsLying)
      if (anim.endsLying) {
        // Hold the lying pose; wait for the next manual action.
        isLying = true
        autoReturnAt = 0
        if (pendingActionId) {
          const next = pendingActionId
          pendingActionId = null
          playAction(next, CROSSFADE)
        }
        return
      }
      isLying = false
      autoReturnAt = 0
      playAction(IDLE_ID, RETURN_CROSSFADE)
      nextRandomAt = performance.now() + 3000 + Math.random() * 4000
    })

    loadAnimations()
  },
  undefined,
  (err) => {
    console.error('VRM load error', err)
    showError('VRM 加载失败')
  },
)

function loadAnimations() {
  let loaded = 0
  let finished = false
  const finish = () => {
    if (finished) return
    finished = true
    if (clips.has(IDLE_ID)) {
      playAction(IDLE_ID)
      mixer?.update(0)
      vrm?.update(0)
    } else {
      poseArmsDown(vrm)
    }
    fitModel(vrm)
    setupSword(vrm)
    nextRandomAt = performance.now() + 3000 + Math.random() * 4000
    window.__vrmReady = true
    console.log('VRM + animations loaded:', clips.size)
  }

  for (const anim of ANIMATIONS) {
    loader.load(
      'https://appassets.androidplatform.net/assets/vrm/animations/' + anim.file,
      (gltf) => {
        const vrmAnimation = gltf.userData.vrmAnimations?.[0]
        if (vrmAnimation) {
          const clip = createVRMAnimationClip(vrmAnimation, vrm)
          if (clip) clips.set(anim.id, clip)
        }
        loaded++
        if (loaded === ANIMATIONS.length) finish()
      },
      undefined,
      (err) => {
        console.error('VRMA load error', anim.file, err)
        loaded++
        if (loaded === ANIMATIONS.length) finish()
      },
    )
  }
}

function poseArmsDown(model) {
  const leftUpperArm = model.humanoid?.getNormalizedBoneNode('leftUpperArm')
  const rightUpperArm = model.humanoid?.getNormalizedBoneNode('rightUpperArm')
  if (leftUpperArm) leftUpperArm.rotation.z = -0.9
  if (rightUpperArm) rightUpperArm.rotation.z = 0.9
  model.scene.updateMatrixWorld(true)
}

function fitModel(model) {
  const box = new THREE.Box3().setFromObject(model.scene)
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  const targetHeight = 1.6
  const scale = targetHeight / Math.max(size.y, 0.001)
  model.scene.scale.setScalar(scale)
  model.scene.position.x -= center.x * scale
  model.scene.position.z -= center.z * scale
  model.scene.position.y -= box.min.y * scale
  model.scene.updateMatrixWorld(true)

  const fitted = new THREE.Box3().setFromObject(model.scene)
  const fittedSize = fitted.getSize(new THREE.Vector3())
  const fittedCenter = fitted.getCenter(new THREE.Vector3())
  const fov = THREE.MathUtils.degToRad(camera.fov)
  const aspect = window.innerWidth / window.innerHeight
  const distance = Math.max(
    fittedSize.y / (2 * Math.tan(fov / 2)),
    fittedSize.x / (2 * Math.tan(fov / 2) * aspect),
  ) * 1.15
  camera.position.set(0, fittedCenter.y, distance)
  camera.lookAt(0, fittedCenter.y, 0)
  camera.near = 0.01
  camera.far = 100
  camera.updateProjectionMatrix()
}

function setupSword(model) {
  model.scene.traverse((obj) => {
    if (obj.isSkinnedMesh && obj.material && /7093258c/i.test(obj.material.name || '')) {
      swordOriginal = obj
    }
  })
  if (!swordOriginal) {
    console.log('sword mesh not found')
    return
  }
  const geo = swordOriginal.geometry.clone()
  geo.computeBoundingBox()
  const box = geo.boundingBox
  const grip = new THREE.Vector3(
    (box.min.x + box.max.x) / 2,
    box.min.y + (box.max.y - box.min.y) * 0.12,
    (box.min.z + box.max.z) / 2,
  )
  geo.translate(-grip.x, -grip.y, -grip.z)
  swordRigid = new THREE.Mesh(geo, swordOriginal.material)
  swordRigid.name = 'SwordRigid'
  swordRigid.visible = false
  swordRigid.frustumCulled = false
  model.scene.add(swordRigid)
  console.log('sword found', swordOriginal.name, 'grip', grip.toArray())
}

function attachSword() {
  if (!swordRigid || !swordOriginal || !vrm) return
  const hand = vrm.humanoid?.getNormalizedBoneNode('rightHand') || vrm.humanoid?.getRawBoneNode('rightHand')
  if (!hand) return
  swordOriginal.visible = false
  swordRigid.visible = true
  hand.updateWorldMatrix(true, false)
  const parent = swordRigid.parent
  parent.updateWorldMatrix(true, false)
  const local = new THREE.Matrix4().copy(parent.matrixWorld).invert().multiply(hand.matrixWorld)
  local.decompose(swordRigid.position, swordRigid.quaternion, swordRigid.scale)
  hand.attach(swordRigid)
  swordAttached = true
  console.log(
    'attachSword hand', hand.name,
    'handPos', hand.getWorldPosition(new THREE.Vector3()).toArray(),
    'swordWorld', swordRigid.getWorldPosition(new THREE.Vector3()).toArray(),
    'swordScale', swordRigid.getWorldScale(new THREE.Vector3()).toArray(),
    'visible', swordRigid.visible,
    'parent', swordRigid.parent?.name,
  )
}

function detachSword() {
  if (!swordRigid || !swordOriginal) return
  swordRigid.visible = false
  swordOriginal.visible = true
  swordAttached = false
}

function playAction(id, fade = CROSSFADE) {
  const anim = ANIMATIONS.find((item) => item.id === id) || ANIMATIONS[0]
  const clip = clips.get(anim.id)
  if (!clip || !mixer) return
  // Lying-only clips need the pet to be on the floor first. If it is standing,
  // play 倒地 and queue the requested clip for when the fall finishes.
  if (anim.requiresLying && !isLying) {
    if (currentActionId === 'q_death' && currentAction && currentAction.isRunning()) {
      pendingActionId = anim.id
      return
    }
    playAction('q_death', fade)
    pendingActionId = anim.id
    return
  }
  if (anim.requiresLying) {
    pendingActionId = null
  } else {
    pendingActionId = null
    isLying = false
  }
  if (anim.id === 'q_sword') {
    attachSword()
  } else if (swordAttached) {
    detachSword()
  }
  const action = mixer.clipAction(clip)
  action.reset()
  action.setLoop(anim.loop ? THREE.LoopRepeat : THREE.LoopOnce, anim.loop ? Infinity : 1)
  action.clampWhenFinished = !anim.loop
  if (currentAction && currentAction !== action) {
    action.crossFadeFrom(currentAction, fade, false)
  }
  action.play()
  currentAction = action
  currentActionId = anim.id
  autoReturnAt = 0
  // Keep 30 fps through the crossfade / short tail after an action.
  activeUntil = performance.now() + Math.max(fade * 1000, 250)
  console.log('action:', anim.id)
  if (!inTick) wakeLoop()
}

function nextAction() {
  const index = ANIMATIONS.findIndex((item) => item.id === currentActionId)
  playAction(ANIMATIONS[(index + 1) % ANIMATIONS.length].id)
}

function setAutoRandom(enabled) {
  autoRandom = !!enabled
  if (autoRandom && currentActionId === IDLE_ID) {
    nextRandomAt = performance.now() + 2000 + Math.random() * 3000
  }
  if (!autoRandom) {
    autoReturnAt = 0
    if (wakeTimer) {
      clearTimeout(wakeTimer)
      wakeTimer = 0
    }
  } else if (sleeping) {
    scheduleWakeForAutoRandom()
  }
}

function setTouchFollow(enabled) {
  touchFollow = !!enabled
  if (!touchFollow) lookUntil = 0
}

function lookAt(nx, ny) {
  if (!touchFollow) return
  lookNx = Math.max(0, Math.min(1, Number(nx) || 0.5))
  lookNy = Math.max(0, Math.min(1, Number(ny) || 0.5))
  lookUntil = performance.now() + 2500
  lookTargetObject.position.set((lookNx - 0.5) * 2.2, 0.9 + (0.5 - lookNy) * 1.4, 1.6)
  if (vrm?.lookAt) vrm.lookAt.target = lookTargetObject
  wakeLoop()
}

window.__vrmPet = {
  playAction,
  nextAction,
  setAutoRandom,
  setTouchFollow,
  lookAt,
  actions: ANIMATIONS.map((item) => item.id),
  getState: () => ({ currentActionId, isLying, pendingActionId, autoRandom, paused, sleeping, actionRunning: !!currentAction?.isRunning(), actionTime: currentAction ? +currentAction.time.toFixed(2) : null }),
  setPaused,
  getPerf: () => {
    const gl = renderer.getContext()
    const attrs = gl?.getContextAttributes?.()
    const delay = paused ? 0 : frameDelay()
    return {
      paused,
      sleeping,
      timerActive: !!renderTimer,
      wakeTimerActive: !!wakeTimer,
      renders: renderCount,
      pixelRatio: renderer.getPixelRatio(),
      antialias: attrs?.antialias ?? null,
      actionFps: ACTION_FPS,
      idleFps: IDLE_FPS,
      holdFps: HOLD_FPS,
      waitingDelayMs: delay > 0 ? Math.round(delay) : 0,
    }
  },
  getPose: () => {
    if (!vrm) return {}
    const out = {}
    for (const bone of ['hips', 'head', 'leftHand', 'rightHand', 'leftFoot', 'rightFoot']) {
      const node = vrm.humanoid?.getNormalizedBoneNode(bone)
      if (node) {
        const p = new THREE.Vector3()
        node.getWorldPosition(p)
        out[bone] = p.toArray().map((v) => +v.toFixed(3))
      }
    }
    return out
  },
}

function frameDelay() {
  if (paused) return 0
  const now = performance.now()
  if (now < activeUntil) return 1000 / ACTION_FPS
  if (touchFollow && now < lookUntil) return 1000 / ACTION_FPS
  if (currentActionId !== IDLE_ID) {
    // Playing a one-shot clip -> 30 fps; finished / holding a pose -> freeze.
    return currentAction && currentAction.isRunning() ? 1000 / ACTION_FPS : -1
  }
  // Idle after the crossfade -> freeze. Auto-random is armed with wakeTimer.
  return -1
}

function tick() {
  renderTimer = 0
  if (paused) return
  inTick = true
  const now = performance.now()
  const dt = Math.min(Math.max((now - lastTickAt) / 1000, 0), 0.12)
  lastTickAt = now
  if (vrm) {
    if (autoReturnAt > 0 && now > autoReturnAt) {
      autoReturnAt = 0
      playAction(IDLE_ID, RETURN_CROSSFADE)
      nextRandomAt = now + 3000 + Math.random() * 4000
    }
    if (autoRandom && currentActionId === IDLE_ID && now > nextRandomAt) {
      // Random idle fidgets only; lying-only clips (倒地/滚/起身) are manual.
      const candidates = ANIMATIONS.filter((item) => item.id !== IDLE_ID && item.id !== lastRandomId && !item.requiresLying && !item.endsLying)
      if (candidates.length) {
        const pick = candidates[Math.floor(Math.random() * candidates.length)]
        playAction(pick.id)
        lastRandomId = pick.id
        autoReturnAt = pick.loop ? now + 6000 : 0
      }
    }
    // Sub-step the animation / spring bones so low-FPS idle/hold frames stay stable.
    const steps = Math.max(1, Math.ceil(dt * 30))
    const sub = dt / steps
    for (let i = 0; i < steps; i++) {
      mixer?.update(sub)
      if (touchFollow && now < lookUntil) {
        const yaw = (lookNx - 0.5) * 0.7
        const pitch = (lookNy - 0.5) * 0.5
        const head = vrm.humanoid?.getNormalizedBoneNode('head')
        const neck = vrm.humanoid?.getNormalizedBoneNode('neck')
        if (head) {
          head.rotation.y += yaw
          head.rotation.x += pitch
        }
        if (neck) {
          neck.rotation.y += yaw * 0.4
          neck.rotation.x += pitch * 0.4
        }
      }
      vrm.update(sub)
    }
  }
  renderer.render(scene, camera)
  renderCount++
  inTick = false
  if (!paused) {
    const delay = frameDelay()
    if (delay < 0) {
      enterSleep()
    } else {
      // Subtract the frame's own cost so the FPS cap is a real target on fast GPUs.
      const spent = performance.now() - now
      renderTimer = setTimeout(tick, Math.max(0, delay - spent))
    }
  }
}

function enterSleep() {
  if (wakeTimer) {
    clearTimeout(wakeTimer)
    wakeTimer = 0
  }
  sleeping = true
  scheduleWakeForAutoRandom()
}

function scheduleWakeForAutoRandom() {
  if (wakeTimer) {
    clearTimeout(wakeTimer)
    wakeTimer = 0
  }
  if (paused || !autoRandom || currentActionId !== IDLE_ID) return
  const wait = Math.max(50, nextRandomAt - performance.now())
  wakeTimer = setTimeout(wakeForRandom, wait)
}

function wakeForRandom() {
  wakeTimer = 0
  if (paused || !autoRandom || currentActionId !== IDLE_ID) return
  // Random idle fidgets only; lying-only clips (倒地/滚/起身) are manual.
  const candidates = ANIMATIONS.filter((item) => item.id !== IDLE_ID && item.id !== lastRandomId && !item.requiresLying && !item.endsLying)
  if (!candidates.length) {
    nextRandomAt = performance.now() + 3000
    scheduleWakeForAutoRandom()
    return
  }
  const pick = candidates[Math.floor(Math.random() * candidates.length)]
  playAction(pick.id)
  lastRandomId = pick.id
  autoReturnAt = pick.loop ? performance.now() + 6000 : 0
}

function startLoop() {
  if (paused || renderTimer || inTick) return
  sleeping = false
  if (wakeTimer) {
    clearTimeout(wakeTimer)
    wakeTimer = 0
  }
  lastTickAt = performance.now()
  tick()
}

function wakeLoop() {
  startLoop()
}

function setPaused(value) {
  const next = !!value
  if (renderTimer) {
    clearTimeout(renderTimer)
    renderTimer = 0
  }
  if (wakeTimer) {
    clearTimeout(wakeTimer)
    wakeTimer = 0
  }
  paused = next
  if (paused) {
    sleeping = true
    return
  }
  sleeping = false
  lastTickAt = performance.now()
  tick()
}

startLoop()

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
})

function showError(message) {
  const el = document.getElementById('error')
  if (el) {
    el.textContent = message
    el.style.display = 'block'
  }
}
