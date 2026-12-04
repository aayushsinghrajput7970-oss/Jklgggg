import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RotateCcw, Play, Pause, Grid } from 'lucide-react';

type ModelPreset = 'drone' | 'rover' | 'tower';

function buildOrbitalDrone(): THREE.Group {
  const group = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x3b2d68, metalness: 0.72, roughness: 0.28 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0x8b5cf6,
    emissive: 0x5b21b6,
    emissiveIntensity: 0.75,
    metalness: 0.4,
    roughness: 0.25,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x161224, metalness: 0.85, roughness: 0.35 });

  // Central octagonal hull + upper dome + lower sensor pod
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.55, 8), hullMat);
  core.castShadow = true;
  group.add(core);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), darkMat);
  dome.position.y = 0.26;
  group.add(dome);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.05, 12, 48), accentMat);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  // 4 Rotor booms + turbine nacelles + blades
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2 + Math.PI / 4;
    const armGroup = new THREE.Group();
    armGroup.rotation.y = angle;

    const boom = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.1, 0.14), darkMat);
    boom.position.x = 1.45;
    boom.castShadow = true;
    armGroup.add(boom);

    const shroud = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 10, 28), hullMat);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.x = 2.1;
    armGroup.add(shroud);

    const rotorHub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 12), accentMat);
    rotorHub.position.x = 2.1;
    armGroup.add(rotorHub);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.02, 0.07), accentMat);
    blade.position.x = 2.1;
    blade.name = 'rotorBlade';
    armGroup.add(blade);

    group.add(armGroup);
  }

  // Front optical lens assembly
  const camPod = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.28, 16), darkMat);
  camPod.rotation.x = Math.PI / 2;
  camPod.position.set(0, -0.15, 1.08);
  group.add(camPod);

  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 16), accentMat);
  lens.position.set(0, -0.15, 1.2);
  group.add(lens);

  return group;
}

function buildCyberRover(): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4c1d95, metalness: 0.65, roughness: 0.32 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.15, roughness: 0.85 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xa78bfa,
    emissive: 0x7c3aed,
    emissiveIntensity: 0.8,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.45, 2.5), bodyMat);
  chassis.position.y = 0.55;
  chassis.castShadow = true;
  group.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.4, 1.2), steelMat);
  cabin.position.set(0, 0.95, -0.2);
  cabin.castShadow = true;
  group.add(cabin);

  // Mast + Stereo Sensor Head
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.85, 12), steelMat);
  mast.position.set(0, 1.35, 0.65);
  group.add(mast);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.24), bodyMat);
  head.position.set(0, 1.78, 0.68);
  group.add(head);

  [-0.14, 0.14].forEach((x) => {
    const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 12), glowMat);
    eye.rotation.x = Math.PI / 2;
    eye.position.set(x, 1.78, 0.8);
    group.add(eye);
  });

  // 6 Rocker-Bogie Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 20);
  [-1.08, 1.08].forEach((x) => {
    [-0.95, 0, 0.95].forEach((z) => {
      const wheel = new THREE.Mesh(wheelGeo, tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.36, z);
      wheel.castShadow = true;
      group.add(wheel);

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.28, 12), glowMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(x, 0.36, z);
      group.add(hub);
    });
  });

  return group;
}

function buildCitadelTower(): THREE.Group {
  const group = new THREE.Group();
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e1b2e, metalness: 0.7, roughness: 0.35 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x7c3aed,
    metalness: 0.1,
    roughness: 0.15,
    clearcoat: 1.0,
    emissive: 0x3b0764,
    emissiveIntensity: 0.45,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xc4b5fd, metalness: 0.85, roughness: 0.2 });

  const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.75, 0.4, 8), baseMat);
  plinth.position.y = 0.2;
  plinth.castShadow = true;
  group.add(plinth);

  const lowerTier = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.25, 1.2, 8), glassMat);
  lowerTier.position.y = 1.0;
  lowerTier.castShadow = true;
  group.add(lowerTier);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.06, 12, 32), trimMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 1.62;
  group.add(collar);

  const upperTier = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 1.1, 8), baseMat);
  upperTier.position.y = 2.15;
  upperTier.castShadow = true;
  group.add(upperTier);

  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.9, 8), trimMat);
  spire.position.y = 3.1;
  group.add(spire);

  const halo = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.04, 10, 36), trimMat);
  halo.position.y = 2.6;
  halo.name = 'halo';
  group.add(halo);

  return group;
}

export const ThreeScenePreview: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [preset, setPreset] = useState<ModelPreset>('drone');
  const [paused, setPaused] = useState(false);
  const [wireframe, setWireframe] = useState(false);

  const pausedRef = useRef(paused);
  const resetTriggerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    const width = host.clientWidth || 640;
    const height = host.clientHeight || 420;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(rendererStr);

    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090712);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(4.2, 2.8, 4.8);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.target.set(0, 0.9, 0);

    const resetCam = () => {
      camera.position.set(4.2, 2.8, 4.8);
      controls.target.set(0, 0.9, 0);
      controls.update();
    };
    resetTriggerRef.current = resetCam;

    // Ground Grid & Floor
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(6, 48),
      new THREE.MeshStandardMaterial({ color: 0x100c1e, roughness: 0.75, metalness: 0.2 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const grid = new THREE.GridHelper(10, 20, 0x6d28d9, 0x261c42);
    grid.position.y = 0.01;
    scene.add(grid);

    // Key + Rim Lighting
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(5, 7, 4);
    keyLight.castShadow = !isSoftwareGl;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8b5cf6, 1.4);
    rimLight.position.set(-5, 3, -4);
    scene.add(rimLight);

    const modelGroup =
      preset === 'drone' ? buildOrbitalDrone() : preset === 'rover' ? buildCyberRover() : buildCitadelTower();
    if (preset === 'drone') modelGroup.position.y = 1.1;
    modelGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => {
            if ('wireframe' in m) (m as THREE.MeshStandardMaterial).wireframe = wireframe;
          });
        } else if (mesh.material && 'wireframe' in mesh.material) {
          (mesh.material as THREE.MeshStandardMaterial).wireframe = wireframe;
        }
      }
    });
    scene.add(modelGroup);

    const handleResize = () => {
      if (!host) return;
      const w = host.clientWidth || 640;
      const h = host.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const dt = clock.getDelta();
      if (!pausedRef.current) {
        modelGroup.rotation.y += dt * 0.42;
        modelGroup.traverse((child) => {
          if (child.name === 'rotorBlade') child.rotation.y += dt * 14;
          if (child.name === 'halo') child.rotation.x += dt * 0.9;
        });
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      roomEnv.dispose();
      envTex.dispose();
      pmrem.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry.dispose();
          if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
          else m.material.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [preset, wireframe]);

  return (
    <div className="relative rounded-2xl border border-slate-200 dark:border-white/10 bg-[#090712] overflow-hidden h-[460px]">
      <div ref={containerRef} className="w-full h-full" />

      {/* Consolidated Bottom Control Dock (solid surface, zero backdrop-blur over WebGL) */}
      <div className="absolute bottom-3 inset-x-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#120E1F] border border-white/15 text-white text-xs">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'drone', label: 'Orbital Drone' },
              { id: 'rover', label: 'Cyber Rover' },
              { id: 'tower', label: 'Citadel Tower' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setPreset(item.id)}
              className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                preset === item.id ? 'bg-violet-600 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center gap-1 font-medium"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{paused ? 'Play' : 'Pause'}</span>
          </button>
          <button
            type="button"
            onClick={() => setWireframe((w) => !w)}
            className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1 font-medium ${
              wireframe ? 'bg-violet-600 text-white' : 'bg-white/10 hover:bg-white/20'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>Wire</span>
          </button>
          <button
            type="button"
            onClick={() => resetTriggerRef.current?.()}
            className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center gap-1 font-medium"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
};
