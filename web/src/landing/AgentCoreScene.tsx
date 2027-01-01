import { useEffect, useRef, useState, type RefObject } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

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
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60)
    camera.position.set(0, 0.35, 8.2)

    const resize = () => {
      const w = Math.max(1, host.clientWidth)
      const h = Math.max(1, host.clientHeight)
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()

    const accentHex = dark ? 0x5fd39a : 0x1f6b4a
    const inkHex = dark ? 0xedf2ee : 0x14201a
    const glassTintHex = dark ? 0x14261d : 0xeaf2ed

    // Studio three-point + rim lighting
    const ambient = new THREE.AmbientLight(0xffffff, dark ? 0.55 : 0.9)
    scene.add(ambient)

    const keyLight = new THREE.DirectionalLight(0xf6fbf8, dark ? 2.2 : 2.6)
    keyLight.position.set(4.5, 6, 5)
    scene.add(keyLight)

    const emeraldRim = new THREE.PointLight(accentHex, dark ? 14 : 9, 18, 1.4)
    emeraldRim.position.set(-3.2, -1.6, 3.4)
    scene.add(emeraldRim)

    const topRim = new THREE.PointLight(0xd9f5e6, dark ? 8 : 5, 16, 1.6)
    topRim.position.set(2.4, 4.0, -3.5)
    scene.add(topRim)

    // Root assembly for mouse parallax + scroll rotation
    const rootGroup = new THREE.Group()
    scene.add(rootGroup)

    // 1. Inner Crystalline Core (Icosahedron + wireframe lattice)
    const coreGeo = new THREE.IcosahedronGeometry(0.92, 1)
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: dark ? 0.28 : 0.14,
      roughness: 0.18,
      metalness: 0.12,
      clearcoat: 0.8,
      transparent: true,
      opacity: 0.86,
      flatShading: true,
    })
    const coreMesh = new THREE.Mesh(coreGeo, coreMat)
    rootGroup.add(coreMesh)

    const wireGeo = new THREE.IcosahedronGeometry(1.18, 1)
    const wireEdges = new THREE.EdgesGeometry(wireGeo)
    const wireMat = new THREE.LineBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: dark ? 0.55 : 0.42,
    })
    const wireMesh = new THREE.LineSegments(wireEdges, wireMat)
    rootGroup.add(wireMesh)

    // 2. Five Exploding Glassmorphic Stage Planes (Discover -> Score -> Tailor -> Fill -> Approve)
    const layerGroup = new THREE.Group()
    rootGroup.add(layerGroup)

    const planeGeo = new RoundedBoxGeometry(2.35, 1.48, 0.045, 3, 0.06)
    const planeEdgesGeo = new THREE.EdgesGeometry(planeGeo)
    const planes: Array<{
      group: THREE.Group
      mat: THREE.MeshPhysicalMaterial
      edgeMat: THREE.LineBasicMaterial
      baseIndex: number
    }> = []

    for (let i = 0; i < 5; i += 1) {
      const g = new THREE.Group()
      const mat = new THREE.MeshPhysicalMaterial({
        color: glassTintHex,
        emissive: accentHex,
        emissiveIntensity: 0.04,
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 0.9,
        transparent: true,
        opacity: dark ? 0.34 : 0.46,
      })
      const mesh = new THREE.Mesh(planeGeo, mat)
      g.add(mesh)

      const edgeMat = new THREE.LineBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: dark ? 0.45 : 0.35,
      })
      const edges = new THREE.LineSegments(planeEdgesGeo, edgeMat)
      g.add(edges)

      // Subtle inner precision bar on each glass plane
      const barGeo = new THREE.BoxGeometry(0.68, 0.032, 0.055)
      const barMat = new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.72,
      })
      const bar = new THREE.Mesh(barGeo, barMat)
      bar.position.set(-0.62, 0.46, 0.01)
      g.add(bar)

      layerGroup.add(g)
      planes.push({ group: g, mat, edgeMat, baseIndex: i })
    }

    // 3. Three Tilted Orbital Rings + Travelling Nodes
    const orbitGroup = new THREE.Group()
    rootGroup.add(orbitGroup)
    const orbitNodes: Array<{ mesh: THREE.Mesh; radiusX: number; radiusZ: number; speed: number; offset: number; tilt: THREE.Euler }> = []

    const ringSpecs = [
      { rx: 2.35, rz: 1.85, tilt: new THREE.Euler(0.45, 0.2, 0.18), speed: 0.55 },
      { rx: 2.75, rz: 2.15, tilt: new THREE.Euler(-0.55, 0.4, -0.25), speed: -0.42 },
      { rx: 3.1, rz: 2.5, tilt: new THREE.Euler(0.15, -0.6, 0.48), speed: 0.33 },
    ]

    const nodeGeo = new THREE.SphereGeometry(0.052, 16, 16)
    const nodeMat = new THREE.MeshBasicMaterial({ color: dark ? 0xd9f7e7 : 0x1f6b4a })

    ringSpecs.forEach((spec, idx) => {
      const pts: THREE.Vector3[] = []
      const segments = 96
      for (let s = 0; s <= segments; s += 1) {
        const a = (s / segments) * Math.PI * 2
        const v = new THREE.Vector3(Math.cos(a) * spec.rx, 0, Math.sin(a) * spec.rz)
        v.applyEuler(spec.tilt)
        pts.push(v)
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts)
      const lineMat = new THREE.LineBasicMaterial({
        color: idx === 0 ? accentHex : inkHex,
        transparent: true,
        opacity: idx === 0 ? 0.38 : dark ? 0.16 : 0.12,
      })
      orbitGroup.add(new THREE.Line(lineGeo, lineMat))

      const node = new THREE.Mesh(nodeGeo, nodeMat)
      orbitGroup.add(node)
      orbitNodes.push({
        mesh: node,
        radiusX: spec.rx,
        radiusZ: spec.rz,
        speed: spec.speed,
        offset: idx * 2.1,
        tilt: spec.tilt,
      })
    })

    // 4. Depth-cued Particle Field
    const particleCount = 220
    const particlePos = new Float32Array(particleCount * 3)
    for (let i = 0; i < particleCount; i += 1) {
      const r = 2.2 + ((i * 73) % 100) / 100 * 3.4
      const theta = i * 2.39996
      const phi = Math.acos(1 - 2 * ((i + 0.5) / particleCount))
      particlePos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      particlePos[i * 3 + 1] = r * Math.cos(phi) * 0.72
      particlePos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta)
    }
    const particleGeo = new THREE.BufferGeometry()
    particleGeo.setAttribute('position', new THREE.BufferAttribute(particlePos, 3))
    const particleMat = new THREE.PointsMaterial({
      color: accentHex,
      size: 0.036,
      transparent: true,
      opacity: dark ? 0.62 : 0.48,
      sizeAttenuation: true,
    })
    const particles = new THREE.Points(particleGeo, particleMat)
    rootGroup.add(particles)

    // 5. Approval Shockwave Ring
    const shockGeo = new THREE.RingGeometry(1.15, 1.24, 64)
    const shockMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
    })
    const shockMesh = new THREE.Mesh(shockGeo, shockMat)
    rootGroup.add(shockMesh)

    // Pointer tracking
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 }
    const onPointerMove = (event: PointerEvent) => {
      const nx = (event.clientX / Math.max(1, window.innerWidth)) * 2 - 1
      const ny = (event.clientY / Math.max(1, window.innerHeight)) * 2 - 1
      pointer.tx = nx * 0.32
      pointer.ty = -ny * 0.22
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
      const t = reduced || still ? 0.8 : (now - startTime) * 0.001
      const progress = Math.min(1, Math.max(0, progressRef.current ?? 0))
      const explode = Math.min(1, Math.max(0, explodeRef?.current ?? progress))
      const stamp = Math.min(1, Math.max(0, stampRef.current ?? 0))

      // Smooth pointer damping
      pointer.x += (pointer.tx - pointer.x) * 0.06
      pointer.y += (pointer.ty - pointer.y) * 0.06

      // Camera orbit driven by scroll progress + pointer
      const orbitAngle = progress * Math.PI * 0.65 - 0.28 + pointer.x * 0.55
      const camRadius = 7.9 - explode * 0.8
      camera.position.x = Math.sin(orbitAngle) * camRadius * 0.42
      camera.position.y = 0.45 + pointer.y * 0.65 - progress * 0.25
      camera.position.z = Math.cos(orbitAngle * 0.5) * camRadius
      camera.lookAt(0, 0, 0)

      // Rotate inner crystal
      coreMesh.rotation.y = t * 0.32 + progress * 2.4
      coreMesh.rotation.x = t * 0.18 + Math.sin(t * 0.4) * 0.15
      wireMesh.rotation.y = -t * 0.22 - progress * 1.6
      wireMesh.rotation.z = t * 0.14

      // Explode & highlight the 5 glassmorphic planes
      const activeStage = Math.min(4, Math.floor(progress * 5))
      planes.forEach((p, idx) => {
        const centered = idx - 2
        // When explode=0, planes stack tightly at slight angles; when explode=1, they fan out in Z and X
        const spreadZ = centered * (0.14 + explode * 0.78)
        const spreadX = centered * explode * 0.38
        const spreadY = Math.sin(t * 0.9 + idx * 0.9) * 0.05 + centered * explode * 0.12
        const isActive = idx === activeStage && explode > 0.08

        p.group.position.set(spreadX, spreadY + (isActive ? 0.14 : 0), spreadZ)
        p.group.rotation.set(
          -0.18 + explode * 0.08 + pointer.y * 0.15,
          -0.32 + idx * 0.05 + explode * 0.24 + pointer.x * 0.2,
          0.04 * centered,
        )
        const targetScale = isActive ? 1.09 : 1.0
        p.group.scale.setScalar(targetScale)
        p.mat.emissiveIntensity = isActive ? (dark ? 0.22 : 0.14) : 0.03
        p.edgeMat.opacity = isActive ? 0.92 : dark ? 0.36 : 0.28
      })

      // Orbit nodes
      orbitNodes.forEach((node) => {
        const ang = t * node.speed + node.offset + progress * 2.0
        const pos = new THREE.Vector3(Math.cos(ang) * node.radiusX, 0, Math.sin(ang) * node.radiusZ)
        pos.applyEuler(node.tilt)
        node.mesh.position.copy(pos)
      })

      particles.rotation.y = t * 0.04 + progress * 0.5

      // Approval shockwave
      if (stamp > 0.02 && stamp < 0.98) {
        const s = 1 + stamp * 2.8
        shockMesh.scale.setScalar(s)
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
      wireGeo.dispose()
      wireEdges.dispose()
      wireMat.dispose()
      planeGeo.dispose()
      planeEdgesGeo.dispose()
      planes.forEach((p) => {
        p.mat.dispose()
        p.edgeMat.dispose()
      })
      nodeGeo.dispose()
      nodeMat.dispose()
      particleGeo.dispose()
      particleMat.dispose()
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
