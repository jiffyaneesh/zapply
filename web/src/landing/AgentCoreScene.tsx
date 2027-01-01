import { useEffect, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'

export type AgentCoreSceneProps = {
  reduced: boolean
  still: boolean
  dark: boolean
  progressRef: RefObject<number>
  stampRef: RefObject<number>
  explodeRef?: RefObject<number>
}

function webglAvailable(): boolean {
  try {
    const probe = document.createElement('canvas')
    return Boolean(probe.getContext('webgl2') || probe.getContext('webgl'))
  } catch {
    return false
  }
}

export function AgentCoreScene({
  reduced,
  still,
  dark,
  progressRef,
  stampRef,
  explodeRef,
}: AgentCoreSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [fallback, setFallback] = useState(() => !webglAvailable())

  useEffect(() => {
    if (fallback) return
    const host = hostRef.current
    if (!host) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      setFallback(true)
      return
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    renderer.setPixelRatio(dpr)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = dark ? 1.15 : 1.05
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.className = 'lp-gl'
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60)
    camera.position.set(0, 0.65, 8.8)

    const resize = () => {
      const w = Math.max(1, host.clientWidth)
      const h = Math.max(1, host.clientHeight)
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()

    const accentHex = dark ? 0x5fd39a : 0x1f6b4a
    const shellHex = dark ? 0x1c2721 : 0xdde5df
    const metalHex = dark ? 0x2a3830 : 0xb8c5bd

    // Clean studio lighting
    const ambient = new THREE.AmbientLight(0xffffff, dark ? 0.65 : 1.05)
    scene.add(ambient)

    const keyLight = new THREE.DirectionalLight(0xffffff, dark ? 2.4 : 2.2)
    keyLight.position.set(4.5, 6.5, 5.5)
    scene.add(keyLight)

    const fillLight = new THREE.DirectionalLight(accentHex, dark ? 1.6 : 0.9)
    fillLight.position.set(-5, -2, 3)
    scene.add(fillLight)

    const rimLight = new THREE.PointLight(accentHex, dark ? 10 : 6, 16, 1.5)
    rimLight.position.set(1.5, 3.2, -3.5)
    scene.add(rimLight)

    // Root assembly — positioned cleanly to the right on desktop so hero text stays uncluttered
    const rootGroup = new THREE.Group()
    rootGroup.position.set(1.45, 0, 0)
    rootGroup.rotation.set(0.28, -0.35, 0.08)
    scene.add(rootGroup)

    // 1. Precision Faceted Core Nucleus
    const coreGeo = new THREE.OctahedronGeometry(0.68, 1)
    const coreMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: dark ? 0.24 : 0.12,
      roughness: 0.22,
      metalness: 0.65,
      flatShading: true,
    })
    const coreMesh = new THREE.Mesh(coreGeo, coreMat)
    rootGroup.add(coreMesh)

    // 2. Five Coaxial Precision Wafer Rings (Exploded Reactor Cutaway)
    const ringStack = new THREE.Group()
    rootGroup.add(ringStack)

    const ringGeo = new THREE.CylinderGeometry(1.58, 1.58, 0.11, 48, 1, true)
    const capGeo = new THREE.RingGeometry(1.14, 1.58, 48)
    const edgeGeo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(1.58, 1.58, 0.11, 48))

    const layers: Array<{
      group: THREE.Group
      bodyMat: THREE.MeshStandardMaterial
      edgeMat: THREE.LineBasicMaterial
    }> = []

    for (let i = 0; i < 5; i += 1) {
      const g = new THREE.Group()
      const bodyMat = new THREE.MeshStandardMaterial({
        color: shellHex,
        emissive: accentHex,
        emissiveIntensity: 0.02,
        roughness: 0.28,
        metalness: 0.45,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: dark ? 0.86 : 0.92,
      })

      const wall = new THREE.Mesh(ringGeo, bodyMat)
      g.add(wall)

      const topCap = new THREE.Mesh(capGeo, bodyMat)
      topCap.rotation.x = -Math.PI / 2
      topCap.position.y = 0.055
      g.add(topCap)

      const botCap = new THREE.Mesh(capGeo, bodyMat)
      botCap.rotation.x = Math.PI / 2
      botCap.position.y = -0.055
      g.add(botCap)

      const edgeMat = new THREE.LineBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: dark ? 0.32 : 0.24,
      })
      const edges = new THREE.LineSegments(edgeGeo, edgeMat)
      g.add(edges)

      ringStack.add(g)
      layers.push({ group: g, bodyMat, edgeMat })
    }

    // 3. Two Precision Gimbal Rings
    const gimbalGeo = new THREE.TorusGeometry(2.15, 0.014, 16, 96)
    const gimbalMat = new THREE.MeshStandardMaterial({
      color: metalHex,
      roughness: 0.3,
      metalness: 0.8,
      transparent: true,
      opacity: 0.65,
    })
    const gimbalA = new THREE.Mesh(gimbalGeo, gimbalMat)
    gimbalA.rotation.set(Math.PI / 2.4, 0.2, 0)
    rootGroup.add(gimbalA)

    const gimbalB = new THREE.Mesh(gimbalGeo, gimbalMat)
    gimbalB.scale.setScalar(1.12)
    gimbalB.rotation.set(-Math.PI / 3.1, -0.35, 0.2)
    rootGroup.add(gimbalB)

    // 4. Approval Shockwave Ring
    const shockGeo = new THREE.RingGeometry(1.4, 1.48, 64)
    const shockMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    })
    const shockMesh = new THREE.Mesh(shockGeo, shockMat)
    shockMesh.rotation.x = -Math.PI / 2
    rootGroup.add(shockMesh)

    // Subtle pointer tilt
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 }
    const onPointerMove = (event: PointerEvent) => {
      const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1
      const ny = (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1
      pointer.tx = nx * 0.18
      pointer.ty = -ny * 0.14
    }
    if (!reduced && !still) {
      window.addEventListener('pointermove', onPointerMove, { passive: true })
    }

    const ro = new ResizeObserver(resize)
    ro.observe(host)

    let rafId = 0
    let disposed = false
    const startTime = performance.now()

    const renderFrame = (now: number) => {
      if (disposed) return
      const t = reduced || still ? 0.5 : (now - startTime) * 0.001
      const progress = Math.min(1, Math.max(0, progressRef.current ?? 0))
      const explode = Math.min(1, Math.max(0, explodeRef?.current ?? progress))
      const stamp = Math.min(1, Math.max(0, stampRef.current ?? 0))

      pointer.x += (pointer.tx - pointer.x) * 0.06
      pointer.y += (pointer.ty - pointer.y) * 0.06

      // Keep core on right in Hero, shift smoothly toward right-center in Engine
      const targetX = window.innerWidth < 900 ? 0 : 1.55 - explode * 0.25
      rootGroup.position.x += (targetX - rootGroup.position.x) * 0.08
      rootGroup.rotation.y = -0.35 + progress * 0.9 + pointer.x
      rootGroup.rotation.x = 0.28 + pointer.y * 0.6

      coreMesh.rotation.y = t * 0.35 + progress * 1.8
      coreMesh.rotation.x = t * 0.15

      gimbalA.rotation.z = t * 0.18
      gimbalB.rotation.z = -t * 0.14

      // Explode the 5 coaxial wafer rings cleanly along Y
      const activeStage = Math.min(4, Math.floor(progress * 5))
      layers.forEach((layer, idx) => {
        const centered = idx - 2
        const ySpacing = 0.16 + explode * 0.42
        const targetY = centered * ySpacing
        const isActive = idx === activeStage && explode > 0.05

        layer.group.position.y = targetY
        const s = 1 - Math.abs(centered) * 0.04 + (isActive ? 0.06 : 0)
        layer.group.scale.set(s, 1, s)
        layer.bodyMat.emissiveIntensity = isActive ? (dark ? 0.35 : 0.22) : 0.02
        layer.edgeMat.opacity = isActive ? 0.92 : dark ? 0.28 : 0.2
      })

      if (stamp > 0.02 && stamp < 0.98) {
        shockMesh.scale.setScalar(1 + stamp * 2.4)
        shockMat.opacity = (1 - stamp) * 0.85
      } else {
        shockMat.opacity = 0
      }

      renderer.render(scene, camera)
      if (!reduced && !still) {
        rafId = window.requestAnimationFrame(renderFrame)
      }
    }

    rafId = window.requestAnimationFrame(renderFrame)

    return () => {
      disposed = true
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('pointermove', onPointerMove)
      ro.disconnect()
      coreGeo.dispose()
      coreMat.dispose()
      ringGeo.dispose()
      capGeo.dispose()
      edgeGeo.dispose()
      layers.forEach((l) => {
        l.bodyMat.dispose()
        l.edgeMat.dispose()
      })
      gimbalGeo.dispose()
      gimbalMat.dispose()
      shockGeo.dispose()
      shockMat.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement)
      }
    }
  }, [dark, fallback, progressRef, reduced, stampRef, explodeRef, still])

  if (fallback) {
    return <div className="lp-gl-fallback" aria-hidden="true" />
  }

  return <div className="lp-gl-host" ref={hostRef} aria-hidden="true" />
}
