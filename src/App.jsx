import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, Lightformer, RoundedBox, Sparkles, MeshReflectorMaterial } from '@react-three/drei'
import { EffectComposer, Bloom, Vignette, DepthOfField } from '@react-three/postprocessing'
import * as THREE from 'three'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
gsap.registerPlugin(ScrollTrigger)

const S = THREE.MathUtils.smoothstep
const mobile = typeof window !== 'undefined' && window.innerWidth < 768
const prog = { t: 0, s: 0, intro: 0 } // t = scroll target, s = damped scroll progress

/* ---------- camera path: [progress, position, lookAt, fov] ---------- */
const K = [
  [0, [0, .5, 11], [0, .7, 0], 30], [.12, [2.2, .6, 8], [0, .65, 0], 30],
  [.2, [5, 1.1, 4.5], [0, .6, .5], 34], [.28, [5.4, 1.4, -3.5], [0, .7, 0], 34],
  [.36, [-5, 1.3, -1], [0, .7, 0], 34], [.42, [-2.4, .7, 5], [0, .65, 2], 30],
  [.5, [.9, 2.3, 3.7], [0, .8, 1.2], 36], [.58, [-.4, 1.35, -.5], [-.3, 1, 1.5], 60],
  [.66, [-.42, 1.12, .15], [-.35, 1, 1.6], 58], [.72, [0, 1.2, -7], [0, .7, 2], 40],
  [.8, [3.2, .55, 3.5], [0, .6, 0], 34], [.88, [-3.4, .8, 5], [0, .6, 0], 34],
  [.94, [0, .7, 9], [0, .9, 0], 28], [1, [0, .6, 7], [0, .95, 0], 30],
]
const A = new THREE.Vector3(), B = new THREE.Vector3(), pos = new THREE.Vector3(), tgt = new THREE.Vector3()
function sample(p) {
  let i = 0; while (i < K.length - 2 && p > K[i + 1][0]) i++
  const a = K[i], b = K[i + 1], lin = THREE.MathUtils.clamp((p - a[0]) / (b[0] - a[0]), 0, 1)
  const f = .5 * lin + .5 * S(lin, 0, 1)
  pos.set(...a[1]).lerp(B.set(...b[1]), f); tgt.set(...a[2]).lerp(A.set(...b[2]), f)
  return a[3] + (b[3] - a[3]) * f
}

function Rig() {
  useFrame(({ camera, clock }, dt) => {
    prog.s = THREE.MathUtils.damp(prog.s, prog.t, 4, dt)
    const p = prog.s, drive = S(p, .7, .74) - S(p, .9, .93)
    let fov = sample(p) + drive * 10
    if (camera.aspect < 1) fov = Math.min(fov * 1.5, 80)
    const t = clock.elapsedTime
    camera.position.copy(pos).add(A.set(Math.sin(t * 23) * .008, Math.cos(t * 31) * .008, 0).multiplyScalar(drive * 3 + .3))
    camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(tgt)
  })
}
function Exposure() {
  useFrame(({ gl }) => { gl.toneMappingExposure = THREE.MathUtils.lerp(.02, 1, S(prog.intro, .15, 1)) * (1 + .7 * S(prog.s, .9, 1)) })
}

/* ---------- procedural car (swap for a GLB — see notes) ---------- */
function carbonTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')
  g.fillStyle = '#08080a'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#20232a'
  for (let i = 0; i < 64; i += 16) for (let j = 0; j < 64; j += 16) (i + j) % 32 ? g.fillRect(i, j, 16, 8) : g.fillRect(i, j, 8, 16)
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 6); t.colorSpace = THREE.SRGBColorSpace; return t
}
function Wheel({ x, z, reg, refs }) {
  const side = Math.sign(x)
  return (
    <group position={[x, .38, z]} ref={(g) => { if (g && !refs.current.includes(g)) refs.current.push(g) }}>
      <mesh rotation-z={Math.PI / 2}><cylinderGeometry args={[.38, .38, .3, 40]} /><meshStandardMaterial ref={reg} color="#050505" roughness={.8} transparent /></mesh>
      <mesh rotation-z={Math.PI / 2} position-x={side * .1}><cylinderGeometry args={[.27, .27, .12, 40]} /><meshStandardMaterial ref={reg} color="#9aa0aa" metalness={1} roughness={.25} transparent /></mesh>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} position-x={side * .17} rotation-x={(i * Math.PI) / 5}><boxGeometry args={[.03, .56, .07]} /><meshStandardMaterial ref={reg} color="#d5d9e0" metalness={1} roughness={.2} transparent /></mesh>
      ))}
    </group>
  )
}
function Car() {
  const mats = useRef([]), wheels = useRef([]), spots = useRef([]), engLight = useRef()
  const carbon = useMemo(carbonTex, [])
  const glow = useMemo(() => new THREE.MeshStandardMaterial({ color: '#001440', emissive: '#1c69ff', emissiveIntensity: 0 }), [])
  const hl = useMemo(() => new THREE.MeshStandardMaterial({ color: '#cfe2ff', emissive: '#cfe2ff', emissiveIntensity: 0 }), [])
  const reg = (m) => { if (m && !mats.current.includes(m)) mats.current.push(m) }
  useFrame(({ clock }) => {
    const p = prog.s, on = S(prog.intro, .35, .8), fin = S(p, .9, 1)
    const eng = S(p, .42, .48) - S(p, .54, .58), int = S(p, .55, .6) - S(p, .7, .74)
    const o = 1 - .88 * (S(p, .42, .46) - S(p, .54, .58))
    mats.current.forEach((m) => (m.opacity = o))
    hl.emissiveIntensity = on * (3 + fin * 8)
    glow.emissiveIntensity = .4 + eng * (4 + Math.sin(clock.elapsedTime * 6)) + int * 2.5
    engLight.current.intensity = eng * 25
    spots.current.forEach((s, i) => { if (!s) return; s.intensity = on * (150 + fin * 900); s.target.position.set(i ? .7 : -.7, 0, 30); s.target.updateMatrixWorld() })
    wheels.current.forEach((w) => (w.rotation.x = p * 500))
  })
  const paint = <meshPhysicalMaterial ref={reg} color="#10131c" metalness={.9} roughness={.22} clearcoat={1} clearcoatRoughness={.05} transparent />
  const cf = <meshStandardMaterial ref={reg} map={carbon} metalness={.6} roughness={.35} transparent />
  return (
    <group>
      <RoundedBox args={[1.9, .55, 4.7]} radius={.18} smoothness={4} position-y={.62}>{paint}</RoundedBox>
      <RoundedBox args={[1.6, .46, 2]} radius={.2} smoothness={4} position={[0, 1.08, -.35]}><meshPhysicalMaterial ref={reg} color="#05070a" metalness={1} roughness={.05} clearcoat={1} transparent /></RoundedBox>
      <RoundedBox args={[1.2, .03, 1.3]} radius={.01} position={[0, 1.32, -.35]}>{cf}</RoundedBox>
      <mesh position={[0, .38, 2.4]}><boxGeometry args={[1.9, .05, .3]} />{cf}</mesh>
      <mesh position={[0, .92, -2.25]}><boxGeometry args={[1.5, .05, .28]} />{cf}</mesh>
      <mesh position={[0, .64, 2.34]}><boxGeometry args={[1.05, .38, .06]} /><meshStandardMaterial ref={reg} color="#aab0ba" metalness={1} roughness={.2} transparent /></mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh position={[s * .26, .64, 2.38]}><boxGeometry args={[.42, .3, .05]} /><meshStandardMaterial ref={reg} color="#020203" roughness={.6} transparent /></mesh>
          <mesh position={[s * .72, .8, 2.33]} rotation-z={s * .15} material={hl}><boxGeometry args={[.55, .07, .08]} /></mesh>
          <mesh position={[s * .72, .72, 2.34]} rotation-z={s * .15} material={glow}><boxGeometry args={[.5, .02, .06]} /></mesh>
          <spotLight ref={(l) => (spots.current[s > 0 ? 1 : 0] = l)} position={[s * .7, .75, 2.4]} angle={.45} penumbra={.8} distance={70} color="#dfeaff" />
          <Wheel x={s * .95} z={1.45} reg={reg} refs={wheels} /><Wheel x={s * .95} z={-1.45} reg={reg} refs={wheels} />
        </group>
      ))}
      {/* engine */}
      <group position={[0, .62, 1.3]}>
        <mesh><boxGeometry args={[.7, .3, .9]} /><meshStandardMaterial color="#1a1c21" metalness={1} roughness={.3} /></mesh>
        <mesh position-y={.33}><boxGeometry args={[.5, .05, .85]} /><meshStandardMaterial map={carbon} metalness={.5} roughness={.4} /></mesh>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <group key={i} position={[0, .2, -.36 + i * .145]}>
            <mesh><cylinderGeometry args={[.045, .045, .16, 16]} /><meshStandardMaterial color="#c8ccd4" metalness={1} roughness={.2} /></mesh>
            <mesh position-y={.09} rotation-x={Math.PI / 2} material={glow}><torusGeometry args={[.06, .012, 8, 24]} /></mesh>
          </group>
        ))}
        {[-1, 1].map((s) => <mesh key={s} position={[s * .42, .05, .1]} rotation-z={Math.PI / 2} material={glow}><cylinderGeometry args={[.1, .1, .14, 24]} /></mesh>)}
        <pointLight ref={engLight} color="#1c69ff" distance={5} />
      </group>
      {/* cockpit */}
      <group>
        <RoundedBox args={[1.5, .18, .5]} radius={.05} position={[0, .93, .75]}><meshStandardMaterial color="#0c0d10" roughness={.5} /></RoundedBox>
        <mesh position={[0, 1.03, .62]}><boxGeometry args={[1.45, .02, .04]} /><meshStandardMaterial map={carbon} /></mesh>
        <mesh position={[-.4, 1.06, .55]} rotation-x={-.5} material={glow}><planeGeometry args={[.4, .14]} /></mesh>
        <mesh position={[.1, 1.08, .6]} rotation-x={-.4} material={glow}><planeGeometry args={[.5, .2]} /></mesh>
        <mesh position={[-.4, 1.0, .38]} rotation-x={-1.1}><torusGeometry args={[.17, .026, 12, 40]} /><meshStandardMaterial color="#0a0a0c" roughness={.6} /></mesh>
        <mesh position={[-.4, 1.0, .38]} rotation-x={-1.1}><boxGeometry args={[.02, .03, .36]} /><meshStandardMaterial color="#1c69ff" emissive="#1c69ff" emissiveIntensity={.5} /></mesh>
        {[-.4, .4].map((x) => (
          <group key={x}>
            <RoundedBox args={[.5, .12, .55]} radius={.05} position={[x, .62, -.3]}><meshStandardMaterial color="#0d0e11" roughness={.7} /></RoundedBox>
            <RoundedBox args={[.5, .75, .14]} radius={.06} position={[x, .98, -.62]} rotation-x={-.12}><meshStandardMaterial color="#0d0e11" roughness={.7} /></RoundedBox>
          </group>
        ))}
      </group>
    </group>
  )
}

/* ---------- world ---------- */
function Floor() {
  return (
    <mesh rotation-x={-Math.PI / 2}>
      <planeGeometry args={[240, 240]} />
      {mobile ? <meshStandardMaterial color="#050507" roughness={.35} metalness={.8} />
        : <MeshReflectorMaterial blur={[300, 100]} resolution={512} mixBlur={1} mixStrength={40} roughness={.7} depthScale={1.2} minDepthThreshold={.4} maxDepthThreshold={1.4} color="#060608" metalness={.6} />}
    </mesh>
  )
}
const dummy = new THREE.Object3D()
function City() {
  const grp = useRef(), bm = useRef(), lm = useRef(), bi = useRef(), li = useRef()
  const nb = mobile ? 50 : 90, nl = mobile ? 250 : 500
  useLayoutEffect(() => {
    const r = Math.random, pal = ['#1c69ff', '#ffd9a0', '#ffffff', '#7fb0ff'], c = new THREE.Color()
    for (let i = 0; i < nb; i++) {
      const h = 8 + r() * 40, s = r() < .5 ? -1 : 1
      dummy.position.set(s * (7 + r() * 14), h / 2, 300 + r() * 320); dummy.scale.set(3 + r() * 6, h, 3 + r() * 6); dummy.updateMatrix(); bi.current.setMatrixAt(i, dummy.matrix)
    }
    for (let i = 0; i < nl; i++) {
      const s = r() < .5 ? -1 : 1
      dummy.position.set(s * (5 + r() * 20), .3 + r() * 18, 300 + r() * 320); dummy.scale.setScalar(.25 + r() * .2); dummy.updateMatrix()
      li.current.setMatrixAt(i, dummy.matrix); li.current.setColorAt(i, c.set(pal[(r() * 4) | 0]))
    }
  }, [])
  useFrame(() => {
    const p = prog.s, d = S(p, .66, .72) - S(p, .9, .94)
    grp.current.visible = d > .001; grp.current.position.z = -p * 500; bm.current.opacity = d; lm.current.opacity = d
  })
  return (
    <group ref={grp}>
      <instancedMesh ref={bi} args={[null, null, nb]} frustumCulled={false}><boxGeometry /><meshStandardMaterial ref={bm} color="#0a0b0e" roughness={.6} transparent /></instancedMesh>
      <instancedMesh ref={li} args={[null, null, nl]} frustumCulled={false}><boxGeometry /><meshBasicMaterial ref={lm} toneMapped={false} transparent /></instancedMesh>
    </group>
  )
}
function Streaks() {
  const sr = useRef(), dr = useRef(), sm = useRef(), dm = useRef()
  const seeds = useMemo(() => Array.from({ length: 70 }, () => ({ x: (Math.random() < .5 ? -1 : 1) * (2.2 + Math.random() * 7), y: .1 + Math.random() * 2.8, z: Math.random() * 100, l: 2 + Math.random() * 5 })), [])
  useFrame(() => {
    const p = prog.s, a = S(p, .7, .74) - S(p, .9, .93)
    sr.current.visible = dr.current.visible = a > .01; sm.current.opacity = a * .8; dm.current.opacity = a * .5
    seeds.forEach((s, i) => { dummy.position.set(s.x, s.y, ((((s.z - p * 1400) % 100) + 100) % 100) - 30); dummy.scale.set(1, 1, s.l * (1 + a)); dummy.updateMatrix(); sr.current.setMatrixAt(i, dummy.matrix) })
    for (let i = 0; i < 24; i++) { dummy.position.set(i % 2 ? 3.4 : -3.4, .01, ((((i * 8 - p * 500) % 192) + 192) % 192) - 40); dummy.scale.set(1, 1, 2); dummy.updateMatrix(); dr.current.setMatrixAt(i, dummy.matrix) }
    sr.current.instanceMatrix.needsUpdate = dr.current.instanceMatrix.needsUpdate = true
  })
  return (<>
    <instancedMesh ref={sr} args={[null, null, 70]} frustumCulled={false}><boxGeometry args={[.03, .03, 1]} /><meshBasicMaterial ref={sm} color="#8fb4ff" toneMapped={false} transparent /></instancedMesh>
    <instancedMesh ref={dr} args={[null, null, 24]} frustumCulled={false}><boxGeometry args={[.12, .01, 1]} /><meshBasicMaterial ref={dm} color="#ffffff" toneMapped={false} transparent /></instancedMesh>
  </>)
}
function Effects() {
  return mobile ? (
    <EffectComposer multisampling={0}><Bloom intensity={1.1} luminanceThreshold={.5} mipmapBlur /><Vignette darkness={.8} offset={.3} /></EffectComposer>
  ) : (
    <EffectComposer multisampling={4}><DepthOfField worldFocusDistance={9} worldFocusRange={9} bokehScale={3} /><Bloom intensity={1.2} luminanceThreshold={.55} mipmapBlur /><Vignette darkness={.85} offset={.25} /></EffectComposer>
  )
}
function Scene() {
  return (<>
    <color attach="background" args={['#020203']} /><fog attach="fog" args={['#020203', 14, 80]} />
    <Exposure /><Rig />
    <Environment resolution={256} frames={1}>
      <Lightformer form="rect" intensity={4} position={[0, 6, 0]} rotation-x={Math.PI / 2} scale={[10, 3, 1]} />
      <Lightformer form="rect" intensity={6} color="#1c69ff" position={[-6, 1, 0]} rotation-y={Math.PI / 2} scale={[8, .4, 1]} />
      <Lightformer form="rect" intensity={3} color="#c9d3e6" position={[6, 1.5, 0]} rotation-y={-Math.PI / 2} scale={[8, .3, 1]} />
      <Lightformer form="rect" intensity={2} position={[0, 2, -8]} scale={[10, .5, 1]} />
    </Environment>
    <ambientLight intensity={.05} />
    <pointLight position={[5, 2, -4]} color="#1c69ff" intensity={60} /><pointLight position={[-5, 2, 4]} color="#1c69ff" intensity={40} />
    <Car /><Floor /><City /><Streaks />
    <Sparkles count={mobile ? 60 : 140} scale={[24, 8, 24]} size={2} speed={.3} color="#7fb0ff" opacity={.6} />
    <Effects />
  </>)
}

/* ---------- UI ---------- */
const P = ({ at, hero, last, className = '', children }) => (
  <section className={`panel absolute inset-x-0 h-screen flex px-[6vw] ${className}`} style={{ top: `${at * 800}vh` }} data-hero={hero ? 1 : undefined} data-last={last ? 1 : undefined}>{children}</section>
)
const Tag = ({ children }) => <p className="r text-[11px] tracking-[.5em] text-[#4d8dff] mb-4">{children}</p>
const H = ({ children }) => <h2 className="r font-display font-extrabold uppercase leading-[.9] text-[14vw] md:text-[7vw] bg-gradient-to-b from-white to-zinc-500 bg-clip-text text-transparent">{children}</h2>
const Body = ({ children }) => <p className="r mt-5 max-w-sm text-sm font-light leading-relaxed text-zinc-400">{children}</p>
const Stat = ({ v, dec, unit, label }) => (
  <div className="r"><div className="font-display font-extrabold text-[16vw] md:text-[7vw] leading-none text-white"><span data-count={v} data-dec={dec}>0</span><span className="text-[#1c69ff] text-[.45em] ml-2">{unit}</span></div><div className="text-[10px] tracking-[.3em] text-zinc-500 mt-2">{label}</div></div>
)
const L = ({ x, y, t, s }) => (
  <div className="r float absolute flex items-center gap-3" style={{ left: x, top: y }}>
    <i className="block w-2 h-2 rounded-full bg-[#1c69ff] shadow-[0_0_14px_#1c69ff]" />
    <span className="text-[10px] tracking-[.25em] text-zinc-300"><b className="text-white font-medium">{t}</b><br />{s}</span>
  </div>
)

export default function App() {
  const bar = useRef(), flash = useRef()
  useEffect(() => {
    const lenis = new Lenis({ lerp: .08 })
    lenis.on('scroll', ScrollTrigger.update)
    const tick = (t) => lenis.raf(t * 1000); gsap.ticker.add(tick); gsap.ticker.lagSmoothing(0)
    gsap.to(prog, { intro: 1, duration: 4.5, ease: 'power2.inOut', delay: .3 })
    gsap.fromTo('.hero-h', { letterSpacing: '.9em', filter: 'blur(12px)', opacity: 0 }, { letterSpacing: '.04em', filter: 'blur(0px)', opacity: 1, duration: 3, delay: 2, ease: 'power3.out' })
    ScrollTrigger.create({ trigger: '#scroll', start: 'top top', end: 'bottom bottom', onUpdate: (s) => {
      prog.t = s.progress; bar.current.style.transform = `scaleY(${s.progress})`
      flash.current.style.opacity = THREE.MathUtils.smoothstep(s.progress, .93, 1)
    } })
    gsap.utils.toArray('.panel').forEach((el) => {
      const hero = el.dataset.hero, last = el.dataset.last, items = el.querySelectorAll('.r')
      const tl = gsap.timeline({ scrollTrigger: { trigger: el, start: hero ? 'top top' : 'top 90%', end: hero ? 'bottom top' : 'bottom 10%', scrub: true } })
      if (!hero) tl.fromTo(items, { clipPath: 'inset(0 100% 0 0)', x: -80, skewX: -8 }, { clipPath: 'inset(0 0% 0 0)', x: 0, skewX: 0, stagger: .12, duration: 1, ease: 'none' }).to({}, { duration: 1.2 })
      if (!last) tl.to(items, { clipPath: 'inset(0 0 0 100%)', x: 80, stagger: .05, duration: 1, ease: 'none' })
    })
    document.querySelectorAll('[data-count]').forEach((el) => {
      const v = +el.dataset.count, d = +el.dataset.dec || 0
      ScrollTrigger.create({ trigger: el.closest('.panel'), start: 'top 80%', end: 'top 40%', scrub: true, onUpdate: (s) => (el.textContent = (v * s.progress).toFixed(d)) })
    })
    return () => { lenis.destroy(); gsap.ticker.remove(tick); ScrollTrigger.getAll().forEach((t) => t.kill()) }
  }, [])
  return (<>
    <div className="fixed inset-0 z-0">
      <Canvas dpr={[1, mobile ? 1.5 : 2]} camera={{ fov: 30, near: .1, far: 200 }} gl={{ antialias: false, powerPreference: 'high-performance' }}><Scene /></Canvas>
    </div>
    <div ref={flash} className="fixed inset-0 z-[5] pointer-events-none opacity-0" style={{ background: 'radial-gradient(ellipse at 50% 55%, rgba(190,215,255,.35), transparent 60%)' }} />
    <div className="fixed top-6 left-[6vw] z-20 font-display font-bold tracking-[.4em] text-xs text-zinc-400">M4 COMPETITION</div>
    <div className="fixed right-5 top-[20%] h-[60%] w-px bg-white/10 z-20"><div ref={bar} className="h-full w-full bg-[#1c69ff] origin-top shadow-[0_0_10px_#1c69ff]" style={{ transform: 'scaleY(0)' }} /></div>

    <main id="scroll" className="relative z-10 pointer-events-none" style={{ height: '900vh' }}>
      <P hero className="items-end justify-center text-center pb-[12vh]"><div className="w-full">
        <Tag>BMW M PERFORMANCE</Tag>
        <h1 className="r font-display font-extrabold uppercase leading-[.9] text-[11vw] md:text-[8vw] bg-gradient-to-b from-white to-zinc-500 bg-clip-text text-transparent"><span className="hero-h block">BMW M4 Competition</span></h1>
        <p className="r mt-4 italic text-zinc-300 tracking-[.4em] text-sm">Born to Dominate.</p>
        <div className="r scroll-ind mx-auto mt-10" />
      </div></P>
      <P at={.2} className="items-center justify-end text-right"><div><Tag>01 — EXTERIOR</Tag><H>Sculpted<br />by air.</H><Body>Laser-sharp lights. Muscular haunches. Every surface shaped by the wind.</Body></div></P>
      <P at={.3} className="items-center"><div><Tag>CARBON</Tag><H>Carbon,<br />everywhere.</H><Body>Carbon-fiber roof, splitter and trim shave weight and sharpen the stance.</Body></div></P>
      <P at={.42} className="items-center justify-end text-right"><div><Tag>THE FACE</Tag><H>Hungrier<br />than ever.</H><Body>The signature kidney grille, framed by aggressive headlights.</Body></div></P>
      <P at={.5} className="items-end pb-[10vh]"><div className="w-full">
        <Tag>02 — POWER</Tag>
        <div className="grid md:grid-cols-3 gap-8"><Stat v={3} dec={1} unit="L" label="TWIN-TURBO INLINE-6" /><Stat v={503} dec={0} unit="HP" label="UP TO · VARIES BY CONFIGURATION" /><Stat v={3.4} dec={1} unit="S" label="0–60 MPH · APPROX." /></div>
      </div></P>
      <P at={.65}>
        <div className="pt-[14vh]"><Tag>03 — COCKPIT</Tag><H>Built<br />around you.</H></div>
        <L x="52%" y="52%" t="M STEERING WHEEL" s="Thick-rim grip" /><L x="62%" y="38%" t="CURVED DISPLAY" s="Digital cockpit" /><L x="12%" y="64%" t="M SPORT SEATS" s="Hold you in place" /><L x="58%" y="68%" t="CARBON TRIM" s="Woven, lightweight" />
      </P>
      <P at={.81} className="items-center justify-end text-right"><div><Tag>04 — NIGHT RUN</Tag><H>The city<br />is your track.</H><Body>Neon, rain and apex after apex.</Body></div></P>
      <P at={1} last className="items-end justify-center text-center pb-[10vh]"><div>
        <h2 className="r font-display font-extrabold uppercase leading-[.9] text-[13vw] md:text-[7.5vw] text-white">Not just a car.<br /><span className="text-[#1c69ff]">A statement.</span></h2>
        <a className="r pointer-events-auto inline-block mt-8 px-10 py-4 border border-white/40 text-xs tracking-[.4em] text-white hover:bg-[#1c69ff] hover:border-[#1c69ff] hover:shadow-[0_0_40px_#1c69ff] transition" href="https://www.bmw.com" target="_blank" rel="noopener noreferrer">EXPLORE BMW</a>
      </div></P>
    </main>
  </>)
}
