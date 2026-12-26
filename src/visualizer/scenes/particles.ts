import * as THREE from 'three'
import { NOISE_GLSL } from '../shaders/noise'
import { drive, portraitFit } from '../types'
import type { SceneUpdate, VisualScene } from '../types'
import { createGlowTexture, disposeScene } from './common'

const GALAXY_COUNT = 22_000
const DUST_COUNT = 4_500
const ARMS = 4
const R_MAX = 6.4
const TAU = Math.PI * 2

/** Small deterministic PRNG so the galaxy looks the same on every visit. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const NEBULA_VERTEX = /* glsl */ `
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const NEBULA_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uEnergy;
uniform float uBeat;
uniform float uTrackPulse;
uniform vec3 uBackground;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uAccent;

varying vec3 vDir;

${NOISE_GLSL}

void main() {
  vec3 d = normalize(vDir);
  float n = snoise(d * 2.1 + vec3(uTime * 0.02, 0.0, -uTime * 0.015));
  float m = snoise(d * 4.3 + vec3(0.0, uTime * 0.028, 0.0));
  float neb = smoothstep(0.02, 0.9, n * 0.7 + m * 0.3);
  float neb2 = smoothstep(0.12, 0.95, m * 0.6 - n * 0.4 + 0.25);

  vec3 col = uBackground * (0.85 + 0.15 * d.y);
  col += uPrimary * neb * (0.065 + 0.075 * uBass + 0.05 * uEnergy);
  col += uSecondary * neb2 * (0.05 + 0.06 * uEnergy + 0.035 * uMid);
  col += uAccent * pow(neb * neb2, 2.0) * (0.04 + 0.11 * uBeat + 0.06 * uTrackPulse);

  // Soft galactic band across the sky.
  float band = exp(-abs(dot(d, normalize(vec3(0.25, 0.9, 0.35)))) * 4.6);
  col += mix(uPrimary, uSecondary, 0.5) * band * (0.028 + 0.03 * uEnergy + 0.02 * uBass);

  gl_FragColor = vec4(col, 1.0);
}
`

const GALAXY_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uEnergy;
uniform float uPeak;
uniform float uBeat;
uniform float uBeatPulse;
uniform float uTrackPulse;
uniform float uPointScale;
uniform vec2 uPointer;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uAccent;
uniform vec3 uHighlight;
uniform sampler2D uSpectrum;

attribute vec3 aSeed;
attribute float aBand;
attribute float aSize;

varying vec3 vColor;

const float TAU = 6.28318530718;
const float R_MAX = 6.4;

void main() {
  vec3 p = position;
  float radius = length(p.xz);
  float angle = atan(p.z, p.x);
  float rn = clamp(radius / R_MAX, 0.0, 1.0);

  float bandVal = texture2D(uSpectrum, vec2(aBand, 0.5)).r;

  // Differential rotation: the inner disc turns faster than the rim.
  float spin = (0.14 + 0.34 / (0.6 + radius)) * (1.0 + 0.6 * uBeatPulse + 0.12 * uPeak);
  angle += uTime * spin + aSeed.z * 0.06;

  // Radial breathing: bass swells the inner disc, each ring answers its own band.
  float breathe = 1.0
    + bandVal * (0.03 + 0.13 * uMid)
    + uBass * 0.11 * exp(-radius * 0.35)
    + uBeatPulse * 0.05
    + uTrackPulse * 0.045;
  radius *= breathe;

  // Vertical ripples and beat lift.
  float y = p.y * (1.0 + 0.75 * uBass + 0.9 * uBeatPulse);
  y += sin(angle * 2.0 + radius * 1.15 - uTime * 1.35) * (0.05 + 0.2 * uMid + 0.3 * bandVal * uEnergy);
  y += sin(angle * 2.0 + 0.6) * 0.16 * rn * (1.0 + 0.7 * uTrackPulse + 0.5 * uBeatPulse);
  y += uPointer.y * 0.16 * rn;

  vec3 pos = vec3(cos(angle) * radius, y, sin(angle) * radius);
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;

  float core = exp(-radius * 1.3);
  float twinkle = 0.72 + 0.28 * sin(uTime * (1.1 + aSeed.x * 2.8) + aSeed.y * TAU);
  float flare = 1.0
    + 2.3 * bandVal * (0.3 + 0.7 * uEnergy)
    + 1.5 * uBeat * (1.0 - rn * 0.45)
    + 2.6 * core * (0.22 + uBass)
    + 1.2 * uTrackPulse * (0.3 + rn);

  float sizeBoost = 1.0 + 0.85 * bandVal + 0.55 * core * uBass + 0.35 * uPeak;
  gl_PointSize = clamp(aSize * uPointScale * sizeBoost * (19.0 / max(0.6, -mv.z)), 1.0, 18.0 * uPointScale);

  // Colour: hot white core -> primary -> secondary -> accent at the rim.
  vec3 col = mix(uHighlight, uPrimary, smoothstep(0.0, 0.24, rn));
  col = mix(col, uSecondary, smoothstep(0.22, 0.62, rn) * 0.85);
  float rimSweep = 0.5 + 0.5 * sin(angle * 2.0 + aSeed.x * TAU + uTime * 0.35);
  col = mix(col, uAccent, smoothstep(0.6, 1.0, rn) * (0.5 + 0.4 * rimSweep));
  // Busy frequency bands shimmer toward highlight.
  col = mix(col, mix(uHighlight, uSecondary, 0.35), clamp(bandVal * (0.3 + 0.5 * uEnergy), 0.0, 0.65));
  col = mix(col, uAccent, smoothstep(0.9, 1.0, aSeed.x) * 0.3);
  // Gentle highlight on the side of the disc the pointer is on.
  float side = smoothstep(0.2, 1.0, (cos(angle) * uPointer.x + sin(angle) * uPointer.y) * 0.5 + 0.25);
  col = mix(col, uHighlight, side * 0.18);

  vColor = col * twinkle * flare;
}
`

const GALAXY_FRAGMENT = /* glsl */ `
varying vec3 vColor;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  float soft = smoothstep(1.0, 0.0, d);
  soft *= soft;
  float core = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vColor * (soft + core * 0.9), 1.0);
}
`

const DUST_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uEnergy;
uniform float uTreble;
uniform float uPointScale;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uAccent;
uniform vec3 uHighlight;

attribute vec3 aSeed;

varying vec3 vColor;

const float TAU = 6.28318530718;

void main() {
  vec3 p = position;
  float ang = uTime * (0.008 + 0.02 * aSeed.y) + aSeed.z * TAU;
  p.xz = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p.xz;
  p.y += sin(uTime * 0.25 + aSeed.x * 21.0 + aSeed.z * TAU) * 0.4;

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp((0.7 + aSeed.x * 1.7) * uPointScale * (30.0 / max(1.0, -mv.z)), 1.0, 10.0 * uPointScale);

  float twinkle = 0.55 + 0.45 * sin(uTime * (0.7 + aSeed.y * 2.4) + aSeed.z * TAU);
  vec3 col = mix(uSecondary, uAccent, aSeed.y);
  col = mix(col, uPrimary, step(0.62, aSeed.x) * 0.65);
  col = mix(col, uHighlight, step(0.93, aSeed.x) * 0.8);
  vColor = col * twinkle * (0.2 + 0.22 * uEnergy + 0.26 * uTreble);
}
`

const DUST_FRAGMENT = /* glsl */ `
varying vec3 vColor;

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, d);
  a = a * a * (0.6 + 0.4 * smoothstep(0.5, 0.0, d));
  gl_FragColor = vec4(vColor * a, 1.0);
}
`

export function createParticlesScene(): VisualScene {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 140)
  const glowTexture = createGlowTexture()
  let pointScale = 1.2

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
    uPointScale: { value: pointScale },
    uPointer: { value: new THREE.Vector2(0, 0) },
    uSpectrum: { value: null as THREE.Texture | null },
    uPrimary: { value: new THREE.Color('#1ed760') },
    uSecondary: { value: new THREE.Color('#22d3ee') },
    uAccent: { value: new THREE.Color('#f43f8e') },
    uHighlight: { value: new THREE.Color('#eafff2') },
    uBackground: { value: new THREE.Color('#060a12') },
  }

  // --- Nebula backdrop --------------------------------------------------------
  const backdropGeometry = new THREE.SphereGeometry(46, 48, 32)
  const backdropMaterial = new THREE.ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: NEBULA_VERTEX,
    fragmentShader: NEBULA_FRAGMENT,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  })
  const backdrop = new THREE.Mesh(backdropGeometry, backdropMaterial)
  backdrop.renderOrder = -10
  backdrop.frustumCulled = false
  scene.add(backdrop)

  // --- Spiral galaxy ----------------------------------------------------------
  const random = mulberry32(0x51a7e5)
  const gauss = (): number => {
    let u = 0
    while (u === 0) u = random()
    const v = random()
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v)
  }

  const positions = new Float32Array(GALAXY_COUNT * 3)
  const seeds = new Float32Array(GALAXY_COUNT * 3)
  const bands = new Float32Array(GALAXY_COUNT)
  const sizes = new Float32Array(GALAXY_COUNT)

  for (let index = 0; index < GALAXY_COUNT; index += 1) {
    const kind = random()
    let radius: number
    let angle: number
    let height: number

    if (kind < 0.11) {
      // Central bulge.
      radius = R_MAX * 0.42 * Math.pow(random(), 1.8)
      angle = random() * TAU
      height = gauss() * 0.16 * Math.max(0.2, 1 - radius / (R_MAX * 0.5))
    } else if (kind < 0.3) {
      // Diffuse field stars between the arms.
      radius = R_MAX * (0.12 + 0.88 * Math.pow(random(), 0.85))
      angle = random() * TAU
      height = gauss() * 0.16 * (1 - 0.45 * (radius / R_MAX))
    } else {
      const arm = index % ARMS
      radius = R_MAX * (0.1 + 0.9 * Math.pow(random(), 0.82))
      angle = arm * (TAU / ARMS) + radius * 0.95 + gauss() * (0.3 + 0.08 * (radius / R_MAX))
      height = gauss() * 0.12 * (1 - 0.4 * (radius / R_MAX)) + 0.05 * Math.sin(angle * 2.0) * (radius / R_MAX)
    }

    const offset = index * 3
    positions[offset] = Math.cos(angle) * radius
    positions[offset + 1] = height
    positions[offset + 2] = Math.sin(angle) * radius
    seeds[offset] = random()
    seeds[offset + 1] = random()
    seeds[offset + 2] = random()

    const rn = Math.min(1, Math.max(0, radius / R_MAX))
    const bandValue = Math.min(63, Math.max(0, Math.pow(rn, 0.9) * 63 + (random() - 0.5) * 5))
    bands[index] = bandValue / 63
    let size = 0.55 + random() * 0.9
    if (kind < 0.11) size *= 0.85
    if (random() > 0.985) size *= 1.9
    sizes[index] = size
  }

  const galaxyGeometry = new THREE.BufferGeometry()
  galaxyGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  galaxyGeometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 3))
  galaxyGeometry.setAttribute('aBand', new THREE.BufferAttribute(bands, 1))
  galaxyGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
  const galaxyMaterial = new THREE.ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: GALAXY_VERTEX,
    fragmentShader: GALAXY_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const galaxy = new THREE.Points(galaxyGeometry, galaxyMaterial)
  galaxy.frustumCulled = false
  galaxy.renderOrder = 2

  const disc = new THREE.Group()
  disc.add(galaxy)
  scene.add(disc)

  // --- Distant halo dust ------------------------------------------------------
  const dustPositions = new Float32Array(DUST_COUNT * 3)
  const dustSeeds = new Float32Array(DUST_COUNT * 3)
  for (let index = 0; index < DUST_COUNT; index += 1) {
    const u = random() * 2 - 1
    const phi = random() * TAU
    const s = Math.sqrt(Math.max(0, 1 - u * u))
    const radius = 8 + random() * 8
    const offset = index * 3
    dustPositions[offset] = s * Math.cos(phi) * radius
    dustPositions[offset + 1] = u * radius * 0.62
    dustPositions[offset + 2] = s * Math.sin(phi) * radius
    dustSeeds[offset] = random() * random()
    dustSeeds[offset + 1] = random()
    dustSeeds[offset + 2] = random()
  }
  const dustGeometry = new THREE.BufferGeometry()
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3))
  dustGeometry.setAttribute('aSeed', new THREE.BufferAttribute(dustSeeds, 3))
  const dustMaterial = new THREE.ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: DUST_VERTEX,
    fragmentShader: DUST_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const dust = new THREE.Points(dustGeometry, dustMaterial)
  dust.frustumCulled = false
  dust.renderOrder = 1
  scene.add(dust)

  // --- Core glow --------------------------------------------------------------
  const coreMaterial = new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0xffffff,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    opacity: 0.4,
  })
  const coreGlow = new THREE.Sprite(coreMaterial)
  coreGlow.position.set(0, 0, 0)
  coreGlow.renderOrder = 6
  scene.add(coreGlow)

  const scratch = new THREE.Color()

  function update(update: SceneUpdate): void {
    const { audio, palette, time, intensity, pointerX, pointerY, trackPulse } = update
    const bass = drive(audio.bass, intensity, 1.7)
    const mid = drive(audio.mid, intensity, 1.7)
    const treble = drive(audio.treble, intensity, 1.7)
    const energy = drive(audio.energy, intensity, 1.6)
    const peak = drive(audio.peak, intensity, 1.6)
    const beat = Math.min(1.3, audio.beat * Math.min(1.25, 0.45 + intensity * 0.55))
    const beatPulse = Math.min(1.25, audio.beatPulse * Math.min(1.2, 0.5 + intensity * 0.5))
    const track = trackPulse * Math.min(1.1, 0.55 + intensity * 0.45)
    const drift = update.reducedMotion ? 0.3 : 1

    shared.uTime.value = time
    shared.uBass.value = bass
    shared.uMid.value = mid
    shared.uTreble.value = treble
    shared.uEnergy.value = energy
    shared.uPeak.value = peak
    shared.uBeat.value = beat
    shared.uBeatPulse.value = beatPulse
    shared.uTrackPulse.value = track
    shared.uPointScale.value = pointScale
    shared.uPointer.value.set(pointerX, pointerY)
    shared.uSpectrum.value = update.spectrumTexture
    shared.uPrimary.value.copy(palette.primary)
    shared.uSecondary.value.copy(palette.secondary)
    shared.uAccent.value.copy(palette.accent)
    shared.uHighlight.value.copy(palette.highlight)
    shared.uBackground.value.copy(palette.background)

    // Tilt the disc toward the camera and let the pointer lean it.
    disc.rotation.x = 0.38 + Math.sin(time * 0.07) * 0.05 * drift + pointerY * 0.12
    disc.rotation.z = pointerX * -0.08
    disc.rotation.y = Math.sin(time * 0.05) * 0.18 * drift + pointerX * 0.12

    coreMaterial.color.copy(scratch.copy(palette.highlight).lerp(palette.primary, 0.4))
    coreMaterial.opacity = Math.min(0.95, 0.38 + 0.24 * bass + 0.22 * energy + 0.14 * track)
    const coreSize = 3.0 + 1.9 * bass + 1.0 * beatPulse + 0.8 * track
    coreGlow.scale.set(coreSize, coreSize, 1)

    // Slow orbiting camera above the disc.
    const fit = portraitFit(update.aspect) * (update.aspect < 0.8 ? 1.12 : 1)
    const distance = 8.15 * fit
    const orbit = time * 0.06 * drift + pointerX * 0.25
    camera.position.set(
      Math.sin(orbit) * distance * 0.85 + pointerX * 0.6,
      2.15 + Math.sin(time * 0.1) * 0.35 * drift + pointerY * 0.55,
      Math.cos(orbit) * distance,
    )
    camera.lookAt(0, -0.1, 0)
  }

  function resize(width: number, height: number, pixelRatio: number): void {
    camera.aspect = width / Math.max(1, height)
    camera.updateProjectionMatrix()
    pointScale = pixelRatio * Math.min(2, Math.max(0.7, height / 900))
    shared.uPointScale.value = pointScale
  }

  function dispose(): void {
    disposeScene(scene)
  }

  return { scene, camera, update, resize, dispose }
}
