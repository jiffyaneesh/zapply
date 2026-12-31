import { useEffect, useRef } from 'react'
import { animate, type JSAnimation } from 'animejs'
import 'animejs/adapters/three'
import * as THREE from 'three'

type DeskSceneProps = {
  reduced: boolean
}

function paperTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Paper texture needs a 2D canvas')
  ctx.fillStyle = '#f4efe4'
  ctx.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 1400; i += 1) {
    const shade = 220 + Math.floor(Math.random() * 28)
    ctx.fillStyle = `rgba(${shade}, ${shade - 8}, ${shade - 18}, 0.18)`
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 1.4, 1.4)
  }
  ctx.strokeStyle = 'rgba(31, 107, 74, 0.16)'
  ctx.lineWidth = 2
  for (let y = 72; y < 460; y += 28) {
    ctx.beginPath()
    ctx.moveTo(48, y)
    ctx.lineTo(464, y)
    ctx.stroke()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function stampTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Stamp texture needs a 2D canvas')
  ctx.fillStyle = '#1f6b4a'
  ctx.fillRect(0, 0, 256, 256)
  ctx.strokeStyle = '#f5f4ef'
  ctx.lineWidth = 10
  ctx.strokeRect(28, 28, 200, 200)
  ctx.fillStyle = '#f5f4ef'
  ctx.font = '700 120px Syne, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('Z', 128, 136)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function scrollProgress(): number {
  const max = document.documentElement.scrollHeight - window.innerHeight
  if (max <= 0) return 0
  return Math.min(1, Math.max(0, window.scrollY / max))
}

function webglAvailable(): boolean {
  try {
    const probe = document.createElement('canvas')
    return Boolean(probe.getContext('webgl'))
  } catch {
    return false
  }
}

export function DeskScene({ reduced }: DeskSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const failed = !webglAvailable()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || failed) return

    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40)
    const rig = new THREE.Group()
    const idle = new THREE.Group()
    scene.add(rig)
    rig.add(idle)

    const paper = paperTexture()
    const stampFace = stampTexture()
    const disposables: Array<THREE.BufferGeometry | THREE.Material | THREE.Texture> = [paper, stampFace]

    const desk = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.22, 4.6),
      new THREE.MeshStandardMaterial({ color: '#3c2c24', roughness: 0.72, metalness: 0.04 }),
    )
    desk.position.y = -0.2
    idle.add(desk)
    disposables.push(desk.geometry, desk.material)

    const sheets: THREE.Mesh[] = []
    for (let i = 0; i < 5; i += 1) {
      const sheet = new THREE.Mesh(
        new THREE.BoxGeometry(2.35, 0.03, 3.05),
        new THREE.MeshStandardMaterial({
          map: paper,
          color: i === 4 ? '#f7f4ec' : '#efe8da',
          roughness: 0.86,
          metalness: 0,
        }),
      )
      sheet.position.set(0.15, 0.02 + i * 0.045, 0.05)
      sheet.rotation.y = (i - 2) * 0.03
      idle.add(sheet)
      sheets.push(sheet)
      disposables.push(sheet.geometry, sheet.material)
    }

    const stamp = new THREE.Group()
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.72, 24),
      new THREE.MeshStandardMaterial({ color: '#c4a574', roughness: 0.45, metalness: 0.08 }),
    )
    handle.position.y = 0.62
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.28, 0.92),
      new THREE.MeshStandardMaterial({ color: '#8a5a32', roughness: 0.5 }),
    )
    head.position.y = 0.2
    const face = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.04, 0.78),
      new THREE.MeshStandardMaterial({ map: stampFace, roughness: 0.4 }),
    )
    face.position.y = 0.04
    stamp.add(handle, head, face)
    stamp.position.set(1.35, 0.92, 0.28)
    idle.add(stamp)
    disposables.push(handle.geometry, handle.material, head.geometry, head.material, face.geometry, face.material)

    const thread = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.025, 0.025),
      new THREE.MeshStandardMaterial({ color: '#1f6b4a', roughness: 0.35, metalness: 0.1 }),
    )
    thread.position.set(-0.2, 0.28, 1.55)
    thread.scale.x = 0.08
    idle.add(thread)
    disposables.push(thread.geometry, thread.material)

    const hemi = new THREE.HemisphereLight('#f5f4ef', '#1a2420', 1.35)
    const key = new THREE.DirectionalLight('#fff6e8', 2.05)
    key.position.set(3.2, 5.4, 2.4)
    const fill = new THREE.DirectionalLight('#5fd39a', 0.48)
    fill.position.set(-3, 1.5, -2)
    scene.add(hemi, key, fill)

    const pointer = { x: 0, y: 0 }
    const onPointer = (event: PointerEvent) => {
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1
      pointer.y = (event.clientY / window.innerHeight) * 2 - 1
    }
    window.addEventListener('pointermove', onPointer, { passive: true })

    const resize = () => {
      const width = window.innerWidth
      const height = window.innerHeight
      camera.aspect = width / Math.max(height, 1)
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, width < 720 ? 1.25 : 1.75))
      renderer.setSize(width, height, false)
    }
    resize()
    window.addEventListener('resize', resize)

    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.setClearColor(0x000000, 0)

    let idleSpin: JSAnimation | null = null
    if (!reduced) {
      idleSpin = animate(idle, {
        rotateY: [-8, 8],
        duration: 9000,
        ease: 'inOut(2)',
        loop: true,
        alternate: true,
      })
    }

    const look = new THREE.Vector3(0.4, 0.15, 0)
    const renderFrame = () => {
      const progress = reduced ? 0.35 : scrollProgress()
      const mobile = window.innerWidth < 900
      camera.position.set(
        (mobile ? 0.15 : 1.85) + pointer.x * 0.28 - progress * 0.7,
        (mobile ? 3.15 : 2.35) - progress * 0.45 - pointer.y * 0.16,
        (mobile ? 7.1 : 5.7) - progress * 0.9,
      )
      canvas.style.opacity = '1'
      camera.lookAt(look)
      sheets.forEach((sheet, index) => {
        const fan = reduced ? 0.15 : progress
        sheet.position.y = 0.04 + index * (0.05 + fan * 0.16)
        sheet.position.x = 0.15 + (index - 2) * fan * 0.22
        sheet.rotation.z = (index - 2) * fan * 0.08
        sheet.rotation.y = (index - 2) * (0.04 + fan * 0.1)
      })
      stamp.position.y = 1.05 - progress * 0.82
      stamp.rotation.z = -0.18 + progress * 0.18
      thread.scale.x = 0.08 + progress * 0.92
      renderer.render(scene, camera)
    }

    if (reduced) {
      renderFrame()
    } else {
      renderer.setAnimationLoop(() => {
        if (document.hidden) return
        renderFrame()
      })
    }

    return () => {
      idleSpin?.revert()
      renderer.setAnimationLoop(null)
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('resize', resize)
      for (const item of disposables) item.dispose()
      renderer.dispose()
    }
  }, [failed, reduced])

  if (failed) {
    return <img className="lp-gl-fallback" src="/landing/code.jpg" alt="" />
  }

  return <canvas ref={canvasRef} className="lp-gl" aria-hidden="true" />
}
