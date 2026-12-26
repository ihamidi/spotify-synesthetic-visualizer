import * as THREE from 'three'

/** Soft radial sprite texture used for core glows and atmospheric haze. */
export function createGlowTexture(): THREE.CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) {
    throw new Error('2D canvas is unavailable for the glow texture.')
  }
  const half = size / 2
  const gradient = context.createRadialGradient(half, half, 0, half, half, half)
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)')
  gradient.addColorStop(0.16, 'rgba(255, 255, 255, 0.74)')
  gradient.addColorStop(0.4, 'rgba(255, 255, 255, 0.26)')
  gradient.addColorStop(0.72, 'rgba(255, 255, 255, 0.06)')
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, size, size)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

function disposeMaterial(material: THREE.Material): void {
  const map = (material as unknown as { map?: unknown }).map
  if (map instanceof THREE.Texture) map.dispose()
  material.dispose()
}

/** Dispose geometries, materials and material maps owned by a scene. */
export function disposeScene(scene: THREE.Scene): void {
  scene.traverse((object) => {
    const candidate = object as THREE.Object3D & {
      geometry?: THREE.BufferGeometry
      material?: THREE.Material | THREE.Material[]
    }
    candidate.geometry?.dispose()
    if (Array.isArray(candidate.material)) {
      candidate.material.forEach(disposeMaterial)
    } else if (candidate.material) {
      disposeMaterial(candidate.material)
    }
  })
  scene.clear()
}

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = clamp01((value - edge0) / (edge1 - edge0))
  return t * t * (3 - 2 * t)
}
