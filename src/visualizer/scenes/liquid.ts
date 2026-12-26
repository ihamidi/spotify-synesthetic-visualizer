import * as THREE from 'three'
import { NOISE_GLSL } from '../shaders/noise'
import { drive, portraitFit } from '../types'
import type { SceneUpdate, VisualScene } from '../types'
import { createGlowTexture, disposeScene } from './common'

const BLOB_RADIUS = 1.32
const BLOB_DETAIL = 44
const HALO_DETAIL = 20
const DROPLET_COUNT = 7

/**
 * Shared displacement used by the blob and its halo. Returns the radius of the
 * surface for a unit direction; `field` receives the raw noise value for shading.
 */
const DISPLACE_GLSL = /* glsl */ `
const float BLOB_RADIUS = ${BLOB_RADIUS.toFixed(3)};

float liquidRadius(vec3 dir, float t, float bass, float mid, float peak, float beatDrive, out float field) {
  float n1 = snoise(dir * 1.32 + vec3(0.0, t * 0.16, t * 0.10));
  float n2 = snoise(dir * 2.85 + vec3(t * 0.24, t * 0.05, -t * 0.17));
  float n3 = snoise(dir * 5.6 + vec3(-t * 0.30, t * 0.22, 0.0));
  float slow = n1 * 0.62 + n2 * 0.30;
  field = slow + n3 * (0.10 + 0.22 * peak);

  float amp = 0.16 + 0.32 * bass + 0.07 * mid;
  float r = 1.0 + slow * amp + n3 * (0.025 + 0.085 * peak);
  r += beatDrive * (0.02 + 0.055 * beatDrive) * sin(dir.y * 11.0 + dir.x * 7.0 + t * 4.2);
  r *= 1.0 + 0.035 * bass;
  return BLOB_RADIUS * r;
}
`

const BLOB_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uBass;
uniform float uMid;
uniform float uPeak;
uniform float uBeatDrive;

varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec3 vLocal;
varying float vField;
varying float vRadius;

${NOISE_GLSL}
${DISPLACE_GLSL}

void main() {
  vec3 p = normalize(position);
  float field;
  float r0 = liquidRadius(p, uTime, uBass, uMid, uPeak, uBeatDrive, field);

  // Recompute the normal from two displaced tangent neighbours.
  vec3 helper = abs(p.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 tangent = normalize(cross(p, helper));
  vec3 bitangent = cross(p, tangent);
  float eps = 0.032;
  vec3 p1 = normalize(p + tangent * eps);
  vec3 p2 = normalize(p + bitangent * eps);
  float d1;
  float d2;
  float r1 = liquidRadius(p1, uTime, uBass, uMid, uPeak, uBeatDrive, d1);
  float r2 = liquidRadius(p2, uTime, uBass, uMid, uPeak, uBeatDrive, d2);

  vec3 q0 = p * r0;
  vec3 q1 = p1 * r1;
  vec3 q2 = p2 * r2;
  vec3 n = normalize(cross(q1 - q0, q2 - q0));
  if (dot(n, p) < 0.0) n = -n;

  vec4 world = modelMatrix * vec4(q0, 1.0);
  vWorldPos = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * n);
  vLocal = p;
  vField = field;
  vRadius = r0 / BLOB_RADIUS;

  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const BLOB_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uBass;
uniform float uTreble;
uniform float uEnergy;
uniform float uPeak;
uniform float uBeatPulse;
uniform float uTrackPulse;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uAccent;
uniform vec3 uHighlight;

varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec3 vLocal;
varying float vField;
varying float vRadius;

void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - ndv, 2.7);

  vec3 L1 = normalize(vec3(0.55, 0.85, 0.6));
  vec3 L2 = normalize(vec3(-0.7, -0.25, 0.45));
  float d1 = clamp(dot(N, L1) * 0.5 + 0.5, 0.0, 1.0);
  float d2 = clamp(dot(N, L2) * 0.5 + 0.5, 0.0, 1.0);

  float swirl = vField * 0.55 + vLocal.y * 0.28 + 0.14 * sin(vField * 4.0 + uTime * 0.5);
  vec3 base = mix(uSecondary * 0.5, uPrimary, smoothstep(-0.55, 0.65, swirl));
  base = mix(base, uAccent, smoothstep(0.25, 0.95, -vField + vLocal.x * 0.35) * 0.55);

  // Deep body shading with two soft key lights.
  vec3 col = base * (0.025 + 0.2 * d1 * d1 + 0.08 * d2);
  col += base * smoothstep(0.35, 1.0, swirl) * (0.045 + 0.12 * uEnergy + 0.05 * uBass);

  // Subsurface warmth driven by bass.
  col += uPrimary * pow(ndv, 1.8) * (0.03 + 0.15 * uBass);

  // Thin luminous veins running across the surface.
  float veinWave = vField + 0.2 * sin(uTime * 0.8 + vLocal.y * 9.0) + 0.06 * sin(uTime * 1.7 + vLocal.x * 14.0);
  float veins = smoothstep(0.6, 0.96, veinWave);
  col += mix(uPrimary, uHighlight, 0.3) * veins * (0.16 + 0.46 * uEnergy + 0.25 * uPeak);

  // Iridescent rim light.
  vec3 rimCol = mix(uSecondary, uAccent, 0.5 + 0.5 * sin(vLocal.y * 3.2 + uTime * 0.45));
  rimCol = mix(rimCol, uPrimary, 0.35);
  col += rimCol * fresnel * (0.55 + 0.6 * uEnergy + 0.4 * uPeak + 0.3 * uBeatPulse);
  col += uHighlight * pow(fresnel, 3.0) * (0.22 + 0.25 * uEnergy);

  // Specular highlight modulated by treble.
  vec3 H = normalize(L1 + V);
  col += uHighlight * pow(clamp(dot(N, H), 0.0, 1.0), 96.0) * (0.35 + 0.45 * uTreble);

  // Shimmer when a new track takes over.
  col += mix(uHighlight, uPrimary, 0.5) * uTrackPulse * (0.04 + 0.12 * fresnel);

  gl_FragColor = vec4(col, 1.0);
}
`

const HALO_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uEnergy;
uniform float uPeak;
uniform float uBeatPulse;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uAccent;
uniform vec3 uHighlight;

varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec3 vLocal;
varying float vField;

void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(cameraPosition - vWorldPos);
  float edge = pow(1.0 - abs(dot(N, V)), 3.0);

  vec3 col = mix(uPrimary, uSecondary, 0.5 + 0.5 * sin(vField * 2.5 + uTime * 0.35));
  col = mix(col, uAccent, smoothstep(0.1, 0.8, -vLocal.y + 0.3));
  col = mix(col, uHighlight, edge * 0.35);

  float strength = edge * (0.15 + 0.28 * uEnergy + 0.2 * uPeak + 0.18 * uBeatPulse);
  gl_FragColor = vec4(col * strength, 1.0);
}
`

const BACKDROP_VERTEX = /* glsl */ `
varying vec3 vDir;

void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const BACKDROP_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uBass;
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
  float n1 = snoise(d * 1.7 + vec3(0.0, uTime * 0.03, 0.0));
  float n2 = snoise(d * 3.5 - vec3(uTime * 0.045, 0.0, uTime * 0.02));
  float flow = n1 * 0.62 + n2 * 0.38;

  float glowA = smoothstep(0.08, 0.95, flow + d.y * 0.25);
  float glowB = smoothstep(0.12, 0.95, -flow + d.x * 0.3 - d.y * 0.2);
  float ribbon = pow(max(flow, 0.0), 3.0);

  vec3 col = uBackground * (0.9 + 0.1 * d.y);
  col += uPrimary * glowA * (0.035 + 0.07 * uEnergy + 0.045 * uBass);
  col += uSecondary * glowB * (0.03 + 0.055 * uEnergy);
  col += uAccent * ribbon * (0.02 + 0.055 * uBeat + 0.035 * uTrackPulse);

  gl_FragColor = vec4(col, 1.0);
}
`

export function createLiquidScene(): VisualScene {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 120)

  const glowTexture = createGlowTexture()

  // Shared uniforms: every material references the same objects, so the update
  // loop only writes each value once per frame.
  const shared = {
    uTime: { value: 0 },
    uBass: { value: 0 },
    uMid: { value: 0 },
    uTreble: { value: 0 },
    uEnergy: { value: 0 },
    uPeak: { value: 0 },
    uBeat: { value: 0 },
    uBeatPulse: { value: 0 },
    uBeatDrive: { value: 0 },
    uTrackPulse: { value: 0 },
    uPrimary: { value: new THREE.Color('#1ed760') },
    uSecondary: { value: new THREE.Color('#22d3ee') },
    uAccent: { value: new THREE.Color('#f43f8e') },
    uHighlight: { value: new THREE.Color('#eafff2') },
    uBackground: { value: new THREE.Color('#060a12') },
  }

  // --- Backdrop nebula sphere -------------------------------------------------
  const backdropGeometry = new THREE.SphereGeometry(45, 48, 32)
  const backdropMaterial = new THREE.ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: BACKDROP_VERTEX,
    fragmentShader: BACKDROP_FRAGMENT,
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
  })
  const backdrop = new THREE.Mesh(backdropGeometry, backdropMaterial)
  backdrop.renderOrder = -10
  backdrop.frustumCulled = false
  scene.add(backdrop)

  // --- Liquid blob ------------------------------------------------------------
  const blobGeometry = new THREE.IcosahedronGeometry(1, BLOB_DETAIL)
  const blobMaterial = new THREE.ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: BLOB_VERTEX,
    fragmentShader: BLOB_FRAGMENT,
  })
  const blob = new THREE.Mesh(blobGeometry, blobMaterial)
  blob.frustumCulled = false
  scene.add(blob)

  // --- Additive halo shell ----------------------------------------------------
  const haloGeometry = new THREE.IcosahedronGeometry(1, HALO_DETAIL)
  const haloMaterial = new THREE.ShaderMaterial({
    uniforms: { ...shared },
    vertexShader: BLOB_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const halo = new THREE.Mesh(haloGeometry, haloMaterial)
  halo.frustumCulled = false
  halo.renderOrder = 3
  scene.add(halo)

  // --- Core bloom sprite ------------------------------------------------------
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
  coreGlow.renderOrder = 6
  scene.add(coreGlow)

  // --- Orbiting droplets ------------------------------------------------------
  const dropletGeometry = new THREE.SphereGeometry(0.1, 20, 14)
  const droplets = Array.from({ length: DROPLET_COUNT }, (_, index) => {
    const material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const mesh = new THREE.Mesh(dropletGeometry, material)
    scene.add(mesh)
    return { mesh, material, phase: index * 2.39996, speed: 0.32 + (index % 3) * 0.07 }
  })

  const scratchColor = new THREE.Color()

  function update(update: SceneUpdate): void {
    const { audio, palette, time, intensity, pointerX, pointerY, trackPulse } = update
    const bass = drive(audio.bass, intensity, 1.7)
    const mid = drive(audio.mid, intensity, 1.7)
    const treble = drive(audio.treble, intensity, 1.7)
    const energy = drive(audio.energy, intensity, 1.6)
    const peak = drive(audio.peak, intensity, 1.6)
    const beat = Math.min(1.3, audio.beat * Math.min(1.25, 0.45 + intensity * 0.55))
    const beatPulse = Math.min(1.25, audio.beatPulse * Math.min(1.2, 0.5 + intensity * 0.5))
    const beatDrive = Math.min(1.4, beatPulse * 0.65 + trackPulse * 0.45)

    shared.uTime.value = time
    shared.uBass.value = bass
    shared.uMid.value = mid
    shared.uTreble.value = treble
    shared.uEnergy.value = energy
    shared.uPeak.value = peak
    shared.uBeat.value = beat
    shared.uBeatPulse.value = beatPulse
    shared.uBeatDrive.value = beatDrive
    shared.uTrackPulse.value = trackPulse
    shared.uPrimary.value.copy(palette.primary)
    shared.uSecondary.value.copy(palette.secondary)
    shared.uAccent.value.copy(palette.accent)
    shared.uHighlight.value.copy(palette.highlight)
    shared.uBackground.value.copy(palette.background)

    // Blob motion: slow tumble + pointer parallax + bass swell.
    blob.rotation.y = time * 0.11 + pointerX * 0.35
    blob.rotation.x = Math.sin(time * 0.09) * 0.14 + pointerY * 0.22
    blob.rotation.z = time * 0.03
    const swell = 1 + 0.035 * bass + 0.025 * trackPulse + 0.012 * beatPulse
    blob.scale.setScalar(swell)

    halo.rotation.copy(blob.rotation)
    halo.scale.setScalar(swell * (1.075 + 0.025 * beatPulse + 0.04 * trackPulse))

    coreMaterial.color.copy(scratchColor.copy(palette.primary).lerp(palette.highlight, 0.4))
    coreMaterial.opacity = Math.min(0.45, 0.06 + 0.09 * energy + 0.09 * bass + 0.06 * trackPulse)
    const coreSize = 1.35 + 0.65 * bass + 0.4 * beatPulse + 0.35 * trackPulse
    coreGlow.scale.set(coreSize, coreSize, 1)

    // Droplets orbit on tilted ellipses; treble lifts them outward and twinkles size.
    for (const droplet of droplets) {
      const angle = time * droplet.speed + droplet.phase
      const radius = 2.15 + 0.32 * Math.sin(time * 0.5 + droplet.phase) + treble * 0.55
      const x = Math.cos(angle) * radius
      const z = Math.sin(angle) * radius * 0.72
      const y = Math.sin(angle * 1.3 + droplet.phase * 0.7) * (0.85 + 0.25 * Math.sin(time * 0.35)) + bass * 0.18
      droplet.mesh.position.set(x, y, z)
      const size = (0.34 + 0.36 * Math.sin(droplet.phase * 1.9) ** 2) * (1 + 0.9 * peak + 0.3 * treble)
      droplet.mesh.scale.setScalar(Math.max(0.22, size))
      droplet.mesh.rotation.y = time * 1.2 + droplet.phase

      const mixAB = 0.5 + 0.5 * Math.sin(time * 0.23 + droplet.phase)
      const mixC = 0.5 + 0.5 * Math.sin(time * 0.17 + droplet.phase * 2.1)
      scratchColor.copy(palette.primary).lerp(palette.secondary, mixAB).lerp(palette.accent, mixC * 0.45)
      droplet.material.color.copy(scratchColor).multiplyScalar(0.82)
      droplet.material.opacity = Math.min(0.9, 0.62 + 0.2 * treble + 0.12 * peak)
    }

    // Camera drifts around the blob and leans with the pointer.
    const fit = portraitFit(update.aspect)
    const distance = 6.9 * fit
    const drift = update.reducedMotion ? 0.35 : 1
    const orbit = time * 0.075 * drift + pointerX * 0.28
    camera.position.set(
      Math.sin(orbit) * distance * 0.72 + pointerX * 0.55,
      0.34 + pointerY * 0.45 + Math.sin(time * 0.13) * 0.18 * drift,
      Math.cos(orbit) * distance,
    )
    camera.lookAt(0, -0.3, 0)
    camera.updateProjectionMatrix()
  }

  function resize(width: number, height: number): void {
    const aspect = width / Math.max(1, height)
    camera.aspect = aspect
    camera.updateProjectionMatrix()
  }

  function dispose(): void {
    disposeScene(scene)
  }

  return { scene, camera, update, resize, dispose }
}
