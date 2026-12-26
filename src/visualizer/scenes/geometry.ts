import * as THREE from 'three'
import { SPECTRUM_BANDS } from '../../lib/audio/analysis'
import { drive, portraitFit } from '../types'
import type { SceneUpdate, VisualScene } from '../types'
import { clamp01, createGlowTexture, disposeScene, smoothstep } from './common'

const BAR_COUNT = 64
const BAR_RADIUS = 3.15
const BAR_BASE_Y = -2.3
const ORBITER_COUNT = 6

const BACKDROP_VERTEX = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const BACKDROP_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uBass;
uniform float uEnergy;
uniform float uBeatPulse;
uniform float uTrackPulse;
uniform vec3 uBackground;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uAccent;

varying vec2 vUv;

void main() {
  vec2 p = vUv - 0.5;
  float r = length(p * vec2(1.22, 1.0));

  vec3 col = uBackground * (0.9 + 0.1 * (1.0 - vUv.y));
  col += uPrimary * smoothstep(0.7, 0.0, r) * (0.07 + 0.07 * uEnergy + 0.04 * uBass);
  col += uSecondary * smoothstep(0.78, 0.08, length(p - vec2(-0.24, 0.22))) * 0.055;
  col += uAccent * smoothstep(0.52, 0.0, length(p - vec2(0.29, -0.3))) * (0.035 + 0.035 * uBeatPulse + 0.03 * uTrackPulse);
  col += mix(uPrimary, uSecondary, 0.5) * smoothstep(0.07, 0.0, abs(vUv.y - 0.34)) * (0.05 + 0.06 * uBass + 0.05 * uBeatPulse);
  col *= 0.94 + 0.06 * sin(vUv.y * 760.0);

  gl_FragColor = vec4(col, 1.0);
}
`

const GRID_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uBass;
uniform float uBeatPulse;

varying vec3 vWorld;
varying float vDist;
varying float vWave;

void main() {
  vec3 p = position;
  float d = length(p.xz);
  float wave = sin(d * 1.15 - uTime * 2.1) * 0.1;
  float lift = uBass * 0.42 * exp(-d * 0.16) + uBeatPulse * 0.32 * exp(-d * 0.1);
  p.y += wave + lift;

  vWave = wave + lift;
  vDist = d;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const GRID_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uEnergy;
uniform float uBeatPulse;
uniform float uPeak;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uAccent;
uniform vec3 uHighlight;

varying vec3 vWorld;
varying float vDist;
varying float vWave;

void main() {
  vec2 coord = vWorld.xz * 0.5;
  vec2 grid = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
  float line = 1.0 - min(min(grid.x, grid.y), 1.0);
  float fade = exp(-vDist * 0.068);

  // Beat shock rings racing outward from the centre.
  float ringRadius = (1.0 - uBeatPulse) * 26.0;
  float ring = smoothstep(1.1, 0.0, abs(vDist - ringRadius)) * uBeatPulse;
  float echoRadius = fract(uTime * 0.11) * 26.0;
  float echo = smoothstep(0.55, 0.0, abs(vDist - echoRadius)) * (1.0 - echoRadius / 26.0) * 0.4;

  vec3 lineCol = mix(uSecondary, uPrimary, clamp(vWave * 1.6 + 0.5, 0.0, 1.0));
  lineCol = mix(lineCol, uHighlight, ring * 0.55);
  lineCol = mix(lineCol, uAccent, smoothstep(0.55, 0.98, vDist / 30.0) * 0.5);

  vec3 col = lineCol * line * (0.42 + 0.32 * uEnergy + 0.34 * uBass + 0.4 * uPeak);
  col += mix(uAccent, uPrimary, 0.55) * ring * 1.15;
  col += mix(uSecondary, uPrimary, 0.5) * echo * 0.65;
  // Soft pool of light beneath the structure.
  col += mix(uPrimary, uSecondary, 0.4) * exp(-vDist * 0.3) * (0.06 + 0.1 * uBass + 0.06 * uMid);

  gl_FragColor = vec4(col * fade, 1.0);
}
`

const LINE_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uBass;
uniform float uBeatPulse;
uniform float uTrackPulse;
uniform float uExpand;

varying vec3 vLocal;

void main() {
  vLocal = position;
  float pulse = uExpand + 0.035 * uBass + 0.09 * uBeatPulse + 0.035 * uTrackPulse;
  float ripple = 0.014 * sin(position.y * 2.4 + position.x * 1.7 + uTime * 2.2) * (1.0 + 3.0 * uBeatPulse);
  vec3 p = position * (1.0 + pulse + ripple);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`

const LINE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uPeak;
uniform float uIntensity;
uniform float uGain;
uniform float uStyle;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uAccent;
uniform vec3 uHighlight;
uniform sampler2D uSpectrum;

varying vec3 vLocal;

void main() {
  float coord = clamp(vLocal.y * 0.22 + 0.5, 0.0, 1.0);
  float coord2 = clamp(vLocal.x * 0.22 + 0.5, 0.0, 1.0);
  float s = texture2D(uSpectrum, vec2(coord, 0.5)).r;
  float s2 = texture2D(uSpectrum, vec2(coord2, 0.5)).r;
  float level = s * 0.65 + s2 * 0.35;

  vec3 colA = uStyle < 0.5 ? uPrimary : (uStyle < 1.5 ? uAccent : uHighlight);
  vec3 colB = uStyle < 0.5 ? uSecondary : (uStyle < 1.5 ? uPrimary : uAccent);
  vec3 col = mix(colA, colB, smoothstep(0.05, 0.95, coord));
  col = mix(col, uHighlight, smoothstep(0.35, 0.95, level) * 0.8);

  float sweep = 0.5 + 0.5 * sin(coord * 18.0 + vLocal.x * 5.0 - uTime * 2.6);
  float bright = 0.5 + 0.32 * sweep + level * (0.9 + 0.8 * uIntensity) + uPeak * 0.35;
  gl_FragColor = vec4(col * uGain * bright, 1.0);
}
`

const CORE_VERTEX = /* glsl */ `
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec3 vLocal;

void main() {
  vLocal = position;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorldPos = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const CORE_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uEnergy;
uniform float uBeatPulse;
uniform vec3 uPrimary;
uniform vec3 uAccent;
uniform vec3 uHighlight;

varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec3 vLocal;

void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float diff = clamp(dot(N, normalize(vec3(0.45, 0.8, 0.55))), 0.0, 1.0);
  float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.2);
  float bands = 0.5 + 0.5 * sin(vLocal.y * 26.0 - uTime * 3.0);

  vec3 base = mix(uAccent, uPrimary, smoothstep(-0.4, 0.4, vLocal.y));
  vec3 col = base * (0.14 + diff * diff * 1.25);
  col += base * bands * 0.38 * (0.4 + uEnergy);
  col += mix(uHighlight, uPrimary, 0.25) * fres * (1.4 + 0.8 * uEnergy + 0.6 * uBeatPulse);
  col += uHighlight * uBeatPulse * 0.45;

  gl_FragColor = vec4(col, 1.0);
}
`

export function createGeometryScene(): VisualScene {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 160)
  const glowTexture = createGlowTexture()

  const shared = {
    uTime: { value: 0 },
    uBass: { value: 0 },
    uMid: { value: 0 },
    uTreble: { value: 0 },
    uEnergy: { value: 0 },
    uPeak: { value: 0 },
    uBeat: { value: 0 },
    uBeatPulse: { value: 0 },
    uTrackPulse: { value: 0 },
    uIntensity: { value: 1 },
    uSpectrum: { value: null as THREE.Texture | null },
    uPrimary: { value: new THREE.Color('#1ed760') },
    uSecondary: { value: new THREE.Color('#22d3ee') },
    uAccent: { value: new THREE.Color('#f43f8e') },
    uHighlight: { value: new THREE.Color('#eafff2') },
    uBackground: { value: new THREE.Color('#060a12') },
  }

  // --- Backdrop plane ---------------------------------------------------------
  const backdropGeometry = new THREE.PlaneGeometry(74, 46)
  const backdropMaterial = new THREE.ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: BACKDROP_VERTEX,
    fragmentShader: BACKDROP_FRAGMENT,
    depthTest: false,
    depthWrite: false,
  })
  const backdrop = new THREE.Mesh(backdropGeometry, backdropMaterial)
  backdrop.position.z = -15
  backdrop.renderOrder = -10
  backdrop.frustumCulled = false
  scene.add(backdrop)

  // --- Reactive grid floor ----------------------------------------------------
  const gridGeometry = new THREE.PlaneGeometry(76, 76, 84, 84)
  gridGeometry.rotateX(-Math.PI / 2)
  const gridMaterial = new THREE.ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: GRID_VERTEX,
    fragmentShader: GRID_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const grid = new THREE.Mesh(gridGeometry, gridMaterial)
  grid.position.y = -2.35
  grid.frustumCulled = false
  scene.add(grid)

  // --- Wireframe shells -------------------------------------------------------
  const makeLineMaterial = (style: number, gain: number, expand: number) =>
    new THREE.ShaderMaterial({
      uniforms: { ...shared, uStyle: { value: style }, uGain: { value: gain }, uExpand: { value: expand } },
      vertexShader: LINE_VERTEX,
      fragmentShader: LINE_FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })

  const outerWireGeometry = new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(2.05, 1))
  const outerWireMaterial = makeLineMaterial(0, 0.95, 0.0)
  const outerWire = new THREE.LineSegments(outerWireGeometry, outerWireMaterial)
  outerWire.frustumCulled = false
  scene.add(outerWire)

  const midWireGeometry = new THREE.WireframeGeometry(new THREE.DodecahedronGeometry(1.3, 0))
  const midWireMaterial = makeLineMaterial(1, 1.05, 0.02)
  const midWire = new THREE.LineSegments(midWireGeometry, midWireMaterial)
  midWire.frustumCulled = false
  scene.add(midWire)

  const innerWireGeometry = new THREE.WireframeGeometry(new THREE.OctahedronGeometry(0.98, 0))
  const innerWireMaterial = makeLineMaterial(2, 1.15, 0.01)
  const innerWire = new THREE.LineSegments(innerWireGeometry, innerWireMaterial)
  innerWire.frustumCulled = false
  scene.add(innerWire)

  // --- Solid core octahedron --------------------------------------------------
  const coreGeometry = new THREE.OctahedronGeometry(0.56, 0)
  const coreMaterial = new THREE.ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: CORE_VERTEX,
    fragmentShader: CORE_FRAGMENT,
  })
  const core = new THREE.Mesh(coreGeometry, coreMaterial)
  scene.add(core)

  // --- Core glow + floor haze sprites ----------------------------------------
  const coreGlowMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    opacity: 0.4,
  })
  const coreGlow = new THREE.Sprite(coreGlowMaterial)
  coreGlow.renderOrder = 6
  scene.add(coreGlow)

  const hazeMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.14,
  })
  const haze = new THREE.Sprite(hazeMaterial)
  haze.position.set(0, -2.05, 0)
  haze.renderOrder = 1
  scene.add(haze)

  // --- Ring equalizer (instanced bars) ---------------------------------------
  const barsGeometry = new THREE.BoxGeometry(1, 1, 1)
  const barsMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const bars = new THREE.InstancedMesh(barsGeometry, barsMaterial, BAR_COUNT)
  bars.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  bars.frustumCulled = false
  scene.add(bars)

  const baseRingGeometry = new THREE.TorusGeometry(BAR_RADIUS, 0.022, 8, 160)
  baseRingGeometry.rotateX(Math.PI / 2)
  const baseRingMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const baseRing = new THREE.Mesh(baseRingGeometry, baseRingMaterial)
  baseRing.position.y = BAR_BASE_Y - 0.01
  scene.add(baseRing)

  const haloRingGeometry = new THREE.TorusGeometry(3.95, 0.012, 8, 180)
  haloRingGeometry.rotateX(Math.PI / 2)
  const haloRingMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const haloRing = new THREE.Mesh(haloRingGeometry, haloRingMaterial)
  scene.add(haloRing)

  // --- Orbiting octahedra -----------------------------------------------------
  const orbiterGeometry = new THREE.OctahedronGeometry(0.15, 0)
  const orbiters = Array.from({ length: ORBITER_COUNT }, (_, index) => {
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(orbiterGeometry, material)
    scene.add(mesh)
    return { mesh, material, index }
  })

  const scratch = new THREE.Color()
  const position = new THREE.Vector3()
  const quaternion = new THREE.Quaternion()
  const scale = new THREE.Vector3()
  const euler = new THREE.Euler()
  const matrix = new THREE.Matrix4()

  function update(update: SceneUpdate): void {
    const { audio, palette, time, intensity, pointerX, pointerY, trackPulse } = update
    const bass = drive(audio.bass, intensity, 1.7)
    const mid = drive(audio.mid, intensity, 1.7)
    const treble = drive(audio.treble, intensity, 1.7)
    const energy = drive(audio.energy, intensity, 1.6)
    const peak = drive(audio.peak, intensity, 1.6)
    const beat = Math.min(1.3, audio.beat * Math.min(1.25, 0.45 + intensity * 0.55))
    const beatPulse = Math.min(1.25, audio.beatPulse * Math.min(1.2, 0.5 + intensity * 0.5))
    const drift = update.reducedMotion ? 0.32 : 1

    shared.uTime.value = time
    shared.uBass.value = bass
    shared.uMid.value = mid
    shared.uTreble.value = treble
    shared.uEnergy.value = energy
    shared.uPeak.value = peak
    shared.uBeat.value = beat
    shared.uBeatPulse.value = beatPulse
    shared.uTrackPulse.value = trackPulse
    shared.uIntensity.value = intensity
    shared.uSpectrum.value = update.spectrumTexture
    shared.uPrimary.value.copy(palette.primary)
    shared.uSecondary.value.copy(palette.secondary)
    shared.uAccent.value.copy(palette.accent)
    shared.uHighlight.value.copy(palette.highlight)
    shared.uBackground.value.copy(palette.background)

    // Wireframe shells counter-rotate and breathe with the beat.
    outerWire.rotation.set(
      Math.sin(time * 0.17) * 0.35 + pointerY * 0.25,
      time * 0.22 * drift + pointerX * 0.35,
      time * 0.06 * drift,
    )
    outerWire.scale.setScalar(1 + 0.05 * bass + 0.04 * trackPulse)

    midWire.rotation.set(
      -time * 0.24 * drift + pointerY * -0.2,
      -time * 0.36 * drift + pointerX * -0.25,
      0.5 + time * 0.12 * drift,
    )
    midWire.scale.setScalar(1 + 0.06 * beatPulse + 0.05 * bass)

    innerWire.rotation.set(time * 0.42 * drift, time * 0.3 * drift, pointerX * 0.3)
    innerWire.scale.setScalar(1 + 0.12 * beatPulse + 0.1 * peak)

    core.rotation.set(time * 0.3 * drift + pointerY * 0.3, time * 0.55 * drift + pointerX * 0.4, time * 0.12 * drift)
    core.scale.setScalar(1 + 0.2 * bass + 0.3 * beatPulse + 0.16 * trackPulse)

    coreGlowMaterial.color.copy(scratch.copy(palette.highlight).lerp(palette.primary, 0.55))
    coreGlowMaterial.opacity = Math.min(0.95, 0.32 + 0.26 * bass + 0.22 * energy + 0.15 * trackPulse)
    const glowSize = 2.5 + 1.5 * bass + 1.0 * beatPulse + 0.5 * trackPulse
    coreGlow.scale.set(glowSize, glowSize, 1)

    hazeMaterial.color.copy(scratch.copy(palette.primary).lerp(palette.secondary, 0.35))
    hazeMaterial.opacity = Math.min(0.5, 0.11 + 0.13 * bass + 0.06 * energy + 0.05 * beatPulse)
    haze.scale.set(16, 4.8, 1)

    // Ring equalizer: mirrored 64 bars mapped across the spectrum.
    for (let index = 0; index < BAR_COUNT; index += 1) {
      const mirrorPos = index < BAR_COUNT / 2 ? index : BAR_COUNT - 1 - index
      const bandIndex = Math.min(SPECTRUM_BANDS - 1, Math.round((mirrorPos / 31) * (SPECTRUM_BANDS - 1)))
      const spec = audio.active ? audio.spectrum[bandIndex] : 0
      const weight = 0.65 + 0.5 * (1 - mirrorPos / 31)
      const specLevel = Math.min(1.5, spec * (0.45 + 0.62 * intensity)) * weight
      const idle = (0.065 + 0.045 * (0.5 + 0.5 * Math.sin(time * 1.3 + index * 0.36))) * (0.45 + 0.55 * drift)
      const height = idle + specLevel * 1.75 + beatPulse * 0.1 * (0.35 + 0.65 * (mirrorPos / 31))
      const angle = (index / BAR_COUNT) * Math.PI * 2 + 0.05

      position.set(Math.cos(angle) * BAR_RADIUS, BAR_BASE_Y + height / 2, Math.sin(angle) * BAR_RADIUS)
      euler.set(0, -angle, 0)
      quaternion.setFromEuler(euler)
      const thickness = 0.085 + 0.022 * Math.min(1, specLevel)
      scale.set(thickness, height, thickness)
      matrix.compose(position, quaternion, scale)
      bars.setMatrixAt(index, matrix)

      scratch.copy(palette.primary).lerp(palette.secondary, mirrorPos / 31)
      scratch.lerp(palette.accent, smoothstep(0.5, 1.5, specLevel) * 0.75)
      scratch.lerp(palette.highlight, smoothstep(0.75, 1.6, specLevel) * 0.55)
      scratch.multiplyScalar(0.82 + 0.55 * Math.min(1, specLevel))
      bars.setColorAt(index, scratch)
    }
    bars.instanceMatrix.needsUpdate = true
    if (bars.instanceColor) bars.instanceColor.needsUpdate = true

    baseRingMaterial.color.copy(scratch.copy(palette.secondary).lerp(palette.primary, 0.35 + 0.3 * bass))
    haloRingMaterial.color.copy(scratch.copy(palette.accent).lerp(palette.secondary, 0.5 + 0.5 * Math.sin(time * 0.3)))
    haloRing.rotation.set(Math.sin(time * 0.23) * 0.24 + pointerY * 0.12, time * 0.1 * drift, Math.sin(time * 0.17) * 0.2 + pointerX * 0.12)
    haloRing.position.y = -0.35 + Math.sin(time * 0.27) * 0.28
    haloRing.scale.setScalar(1 + 0.04 * Math.sin(time * 0.4) + 0.05 * beatPulse)

    // Orbiting octahedra.
    for (const orbiter of orbiters) {
      const k = orbiter.index
      const direction = k % 2 === 0 ? 1 : -1
      const angle = time * (0.34 + k * 0.045) * direction * drift + k * 1.7
      const radius = 2.5 + 0.32 * Math.sin(time * 0.4 + k * 1.3) + mid * 0.5
      const y = Math.sin(angle * 1.15 + k * 0.9) * 0.62 + (k - 2.5) * 0.1 + bass * 0.2
      orbiter.mesh.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius)
      orbiter.mesh.rotation.set(time * (0.6 + k * 0.08), time * (0.9 + k * 0.05), k * 0.7)
      const size = Math.max(0.35, (0.72 + 0.5 * Math.sin(k * 2.1) ** 2) * (1 + 1.5 * peak + 0.7 * treble))
      orbiter.mesh.scale.setScalar(size)
      const mixA = clamp01(0.5 + 0.5 * Math.sin(k * 1.9 + time * 0.25))
      const mixB = clamp01(0.5 + 0.5 * Math.cos(k * 1.3 - time * 0.18))
      scratch.copy(palette.primary).lerp(palette.secondary, mixA)
      if (k % 3 === 0) scratch.lerp(palette.accent, 0.65 * mixB)
      else if (k % 3 === 1) scratch.lerp(palette.highlight, 0.35 + 0.3 * mixB)
      else scratch.lerp(palette.accent, 0.3 * mixB)
      scratch.multiplyScalar(0.9 + 0.7 * treble)
      orbiter.material.color.copy(scratch)
    }

    // Oscillating orbit camera.
    const fit = portraitFit(update.aspect)
    const distance = 7.35 * fit
    const orbit = time * 0.14 * drift + pointerX * 0.3
    camera.position.set(
      Math.sin(orbit) * distance * 0.95 + pointerX * 0.6,
      1.55 + Math.sin(time * 0.21) * 0.5 * drift + pointerY * 0.5,
      Math.cos(orbit) * distance,
    )
    camera.lookAt(0, 0.05, 0)
  }

  function resize(width: number, height: number): void {
    camera.aspect = width / Math.max(1, height)
    camera.updateProjectionMatrix()
  }

  function dispose(): void {
    disposeScene(scene)
  }

  return { scene, camera, update, resize, dispose }
}
