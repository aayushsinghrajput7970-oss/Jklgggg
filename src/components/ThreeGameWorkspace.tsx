import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  RotateCcw,
  Play,
  Pause,
  Grid,
  Gamepad2,
  Box,
  ArrowLeft,
  ArrowRight,
  Zap,
  Volume2,
  VolumeX,
} from 'lucide-react';

type WorkspaceSubMode = 'game' | 'inspector';
type ModelPreset = 'drone' | 'rover' | 'tower';

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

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

  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.15, 0.55, 8), hullMat);
  core.castShadow = true;
  group.add(core);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), darkMat);
  dome.position.y = 0.26;
  group.add(dome);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.05, 12, 48), accentMat);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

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

  const camPod = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.28, 16), darkMat);
  camPod.rotation.x = Math.PI / 2;
  camPod.position.set(0, -0.15, 1.08);
  group.add(camPod);

  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 16), accentMat);
  lens.position.set(0, -0.15, 1.2);
  group.add(lens);

  return group;
}

function buildCyberRover(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x4c1d95, metalness: 0.65, roughness: 0.32 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.22 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.15, roughness: 0.85 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xa78bfa,
    emissive: 0x7c3aed,
    emissiveIntensity: 0.85,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.45, 2.5), bodyMat);
  chassis.position.y = 0.55;
  chassis.castShadow = true;
  group.add(chassis);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.4, 1.2), steelMat);
  cabin.position.set(0, 0.95, -0.2);
  cabin.castShadow = true;
  group.add(cabin);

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

  const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.26, 20);
  const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.28, 12);
  [-1.08, 1.08].forEach((x) => {
    [-0.95, 0, 0.95].forEach((z) => {
      const wheel = new THREE.Mesh(wheelGeo, tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.36, z);
      wheel.name = 'roverWheel';
      wheel.castShadow = true;
      group.add(wheel);

      const hub = new THREE.Mesh(hubGeo, glowMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(x, 0.36, z);
      group.add(hub);
    });
  });

  group.scale.setScalar(scale);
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

function buildEnergyOrb(): THREE.Group {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.42, 0),
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x059669,
      emissiveIntensity: 0.85,
      roughness: 0.2,
      metalness: 0.3,
    })
  );
  core.position.y = 0.65;
  g.add(core);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.58, 0.045, 8, 24),
    new THREE.MeshStandardMaterial({
      color: 0xa7f3d0,
      emissive: 0x10b981,
      emissiveIntensity: 0.6,
      roughness: 0.4,
    })
  );
  ring.position.y = 0.65;
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  return g;
}

function buildHazardPylon(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.62, 0.3, 6),
    new THREE.MeshStandardMaterial({ color: 0x27272a, metalness: 0.8, roughness: 0.35 })
  );
  base.position.y = 0.15;
  g.add(base);

  const spike = new THREE.Mesh(
    new THREE.ConeGeometry(0.42, 1.35, 6),
    new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xbe123c,
      emissiveIntensity: 0.65,
      roughness: 0.3,
      metalness: 0.4,
    })
  );
  spike.position.y = 0.95;
  g.add(spike);

  const cap = new THREE.Mesh(
    new THREE.TorusGeometry(0.32, 0.05, 8, 16),
    new THREE.MeshStandardMaterial({ color: 0xfda4af, roughness: 0.6 })
  );
  cap.position.y = 0.72;
  cap.rotation.x = Math.PI / 2;
  g.add(cap);
  return g;
}

function playSynthTone(freq: number, duration = 0.09) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
    window.setTimeout(() => void ctx.close().catch(() => {}), 250);
  } catch {
    // Ignore audio errors when autoplay/audio blocked
  }
}

export const ThreeGameWorkspace: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [subMode, setSubMode] = useState<WorkspaceSubMode>('game');
  const [preset, setPreset] = useState<ModelPreset>('drone');
  const [paused, setPaused] = useState(false);
  const [wireframe, setWireframe] = useState(false);
  const [muted, setMuted] = useState(false);
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [integrity, setIntegrity] = useState(100);
  const [gameOver, setGameOver] = useState(false);

  const pausedRef = useRef(paused);
  const mutedRef = useRef(muted);
  const inputRef = useRef({ left: false, right: false, jumpQueued: false });
  const resetTriggerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (subMode !== 'game') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') inputRef.current.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') inputRef.current.right = true;
      if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        inputRef.current.jumpQueued = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') inputRef.current.left = false;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') inputRef.current.right = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [subMode]);

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = host.clientWidth || 640;
    const height = host.clientHeight || 420;

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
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
    scene.fog = new THREE.FogExp2(0x090712, subMode === 'game' ? 0.022 : 0.015);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 140);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(6, 10, 6);
    keyLight.castShadow = !isSoftwareGl;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8b5cf6, 1.45);
    rimLight.position.set(-6, 4, -5);
    scene.add(rimLight);

    // Extended outdoor terrain + grid fading naturally into horizon fog (no boxed walls)
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 140),
      new THREE.MeshStandardMaterial({ color: 0x0e0a1d, roughness: 0.85, metalness: 0.15 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(100, 50, 0x7c3aed, 0x24193f);
    grid.position.y = 0.01;
    scene.add(grid);

    let frameId = 0;
    let controls: OrbitControls | null = null;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    if (subMode === 'inspector') {
      camera.position.set(4.2, 2.8, 4.8);
      controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.target.set(0, 0.9, 0);

      const modelGroup =
        preset === 'drone' ? buildOrbitalDrone() : preset === 'rover' ? buildCyberRover(1) : buildCitadelTower();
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

      resetTriggerRef.current = () => {
        camera.position.set(4.2, 2.8, 4.8);
        controls?.target.set(0, 0.9, 0);
        controls?.update();
      };

      const tickInspector = () => {
        const dt = Math.min(0.1, clock.getDelta());
        if (!pausedRef.current) {
          modelGroup.rotation.y += dt * 0.42;
          modelGroup.traverse((child) => {
            if (child.name === 'rotorBlade') child.rotation.y += dt * 14;
            if (child.name === 'halo') child.rotation.x += dt * 0.9;
          });
        }
        controls?.update();
        renderer.render(scene, camera);
        if (isSoftwareGl) afterDraw(tickInspector);
        else frameId = requestAnimationFrame(tickInspector);
      };
      tickInspector();
    } else {
      // Interactive 3D Cyber Rover Arena Game
      camera.position.set(0, 5.4, 9.8);
      camera.lookAt(0, 0.7, -5);

      const player = buildCyberRover(0.68);
      player.position.set(0, 0, 0);
      scene.add(player);

      // Perimeter rock beacons flanking the runway
      const beaconGeo = new THREE.DodecahedronGeometry(0.65, 0);
      const beaconMat = new THREE.MeshStandardMaterial({ color: 0x312e81, roughness: 0.75, metalness: 0.25 });
      for (let i = -4; i <= 4; i++) {
        [-7.5, 7.5].forEach((sideX, sIdx) => {
          const rock = new THREE.Mesh(beaconGeo, beaconMat);
          rock.position.set(sideX + (sIdx === 0 ? -0.4 : 0.4), 0.35, i * 6);
          rock.rotation.y = i * 0.7;
          scene.add(rock);
        });
      }

      const entities: Array<{ type: 'orb' | 'pylon'; group: THREE.Group; laneX: number; z: number }> = [];
      let localScore = 0;
      let localIntegrity = 100;
      let localOver = false;
      let playerX = 0;
      let playerY = 0;
      let velY = 0;
      let spawnCooldown = 0.6;

      const resetArena = () => {
        entities.forEach((ent) => scene.remove(ent.group));
        entities.length = 0;
        localScore = 0;
        localIntegrity = 100;
        localOver = false;
        playerX = 0;
        playerY = 0;
        velY = 0;
        player.position.set(0, 0, 0);
        setScore(0);
        setIntegrity(100);
        setGameOver(false);
        setPaused(false);
      };
      resetTriggerRef.current = resetArena;
      resetArena();

      const lanes = [-3.6, -1.8, 0, 1.8, 3.6];

      const tickGame = () => {
        const dt = Math.min(0.08, clock.getDelta());
        if (!pausedRef.current && !localOver) {
          const moveSpeed = 7.2;
          if (inputRef.current.left) playerX = Math.max(-4.2, playerX - moveSpeed * dt);
          if (inputRef.current.right) playerX = Math.min(4.2, playerX + moveSpeed * dt);

          if (inputRef.current.jumpQueued && playerY <= 0.01) {
            velY = 9.2;
            if (!mutedRef.current) playSynthTone(420, 0.08);
          }
          inputRef.current.jumpQueued = false;

          velY -= 24 * dt;
          playerY = Math.max(0, playerY + velY * dt);
          if (playerY === 0) velY = 0;

          player.position.set(playerX, playerY, 0);
          player.rotation.z = THREE.MathUtils.lerp(
            player.rotation.z,
            (inputRef.current.left ? 0.12 : 0) + (inputRef.current.right ? -0.12 : 0),
            0.2
          );
          player.traverse((ch) => {
            if (ch.name === 'roverWheel') ch.rotation.x -= dt * 8;
          });

          // Scroll grid lines visually
          grid.position.z = (grid.position.z + dt * 9) % 2;

          spawnCooldown -= dt;
          if (spawnCooldown <= 0) {
            spawnCooldown = Math.max(0.45, 1.05 - localScore * 0.002);
            const isOrb = Math.random() < 0.56;
            const laneX = lanes[Math.floor(Math.random() * lanes.length)];
            const group = isOrb ? buildEnergyOrb() : buildHazardPylon();
            group.position.set(laneX, 0, -28);
            scene.add(group);
            entities.push({ type: isOrb ? 'orb' : 'pylon', group, laneX, z: -28 });
          }

          const worldSpeed = 10 + Math.min(10, localScore * 0.05);
          for (let i = entities.length - 1; i >= 0; i--) {
            const item = entities[i];
            item.z += worldSpeed * dt;
            item.group.position.z = item.z;
            if (item.type === 'orb') item.group.rotation.y += dt * 2.8;

            const dx = Math.abs(item.laneX - playerX);
            const dz = Math.abs(item.z - 0);

            if (dx < 1.15 && dz < 1.15) {
              if (item.type === 'orb') {
                localScore += 15;
                setScore(localScore);
                setBestScore((prev) => Math.max(prev, localScore));
                if (!mutedRef.current) playSynthTone(680, 0.1);
                scene.remove(item.group);
                entities.splice(i, 1);
                continue;
              } else if (playerY < 0.95) {
                localIntegrity = Math.max(0, localIntegrity - 34);
                setIntegrity(localIntegrity);
                if (!mutedRef.current) playSynthTone(160, 0.16);
                scene.remove(item.group);
                entities.splice(i, 1);
                if (localIntegrity <= 0) {
                  localOver = true;
                  setGameOver(true);
                }
                continue;
              }
            }

            if (item.z > 9) {
              scene.remove(item.group);
              entities.splice(i, 1);
            }
          }
        }

        renderer.render(scene, camera);
        if (isSoftwareGl) afterDraw(tickGame);
        else frameId = requestAnimationFrame(tickGame);
      };
      tickGame();
    }

    const handleResize = () => {
      if (!host) return;
      const w = host.clientWidth || 640;
      const h = host.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      controls?.dispose();
      envTex.dispose();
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
  }, [subMode, preset, wireframe]);

  return (
    <div className="relative rounded-2xl border border-slate-200 dark:border-white/10 bg-[#090712] overflow-hidden h-[470px]">
      <div ref={containerRef} className="w-full h-full" />

      {/* Top HUD (game stats or mode hint — solid background, no backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute top-3 inset-x-3 flex items-center justify-between gap-2 text-xs text-white">
        {subMode === 'game' ? (
          <div className="inline-flex flex-wrap items-center gap-3 px-3 py-1.5 rounded-xl bg-[#120E1F] border border-white/15 font-semibold">
            <span>Score: {score}</span>
            <span>Hull: {integrity}%</span>
            <span className="text-violet-300">Best: {bestScore}</span>
          </div>
        ) : (
          <div className="inline-flex items-center px-3 py-1.5 rounded-xl bg-[#120E1F] border border-white/15 font-semibold">
            <span>Drag to Orbit · Scroll to Zoom</span>
          </div>
        )}

        {gameOver && subMode === 'game' && (
          <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-700 border border-rose-400/40 font-bold">
            <span>Hull Critical</span>
            <button
              type="button"
              onClick={() => resetTriggerRef.current?.()}
              className="px-2 py-0.5 rounded bg-white text-rose-800 font-bold"
            >
              Play Again
            </button>
          </div>
        )}
      </div>

      {/* Bottom Dock: Mode Switcher + Touch / Inspector Controls (Solid surface, >=44px touch buttons) */}
      <div className="absolute bottom-3 inset-x-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#120E1F] border border-white/15 text-white text-xs">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubMode('game')}
            className={`min-h-[38px] px-2.5 rounded-lg font-semibold inline-flex items-center gap-1 ${
              subMode === 'game' ? 'bg-violet-600 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5" />
            <span>3D Arena</span>
          </button>
          <button
            type="button"
            onClick={() => setSubMode('inspector')}
            className={`min-h-[38px] px-2.5 rounded-lg font-semibold inline-flex items-center gap-1 ${
              subMode === 'inspector' ? 'bg-violet-600 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>3D Models</span>
          </button>
        </div>

        {subMode === 'game' ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onPointerDown={() => { inputRef.current.left = true; }}
              onPointerUp={() => { inputRef.current.left = false; }}
              onPointerLeave={() => { inputRef.current.left = false; }}
              aria-label="Steer Left"
              className="min-h-[44px] min-w-[44px] px-3 rounded-lg bg-white/10 active:bg-violet-600 inline-flex items-center justify-center font-bold"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onPointerDown={() => { inputRef.current.jumpQueued = true; }}
              aria-label="Jump Rover"
              className="min-h-[44px] px-3 rounded-lg bg-violet-600 active:bg-violet-500 inline-flex items-center gap-1 font-bold"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Jump</span>
            </button>
            <button
              type="button"
              onPointerDown={() => { inputRef.current.right = true; }}
              onPointerUp={() => { inputRef.current.right = false; }}
              onPointerLeave={() => { inputRef.current.right = false; }}
              aria-label="Steer Right"
              className="min-h-[44px] min-w-[44px] px-3 rounded-lg bg-white/10 active:bg-violet-600 inline-flex items-center justify-center font-bold"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="min-h-[44px] min-w-[44px] rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => resetTriggerRef.current?.()}
              aria-label="Restart 3D Game"
              className="min-h-[44px] min-w-[44px] rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center justify-center"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {(['drone', 'rover', 'tower'] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setPreset(item)}
                className={`min-h-[36px] px-2.5 rounded-lg font-semibold capitalize ${
                  preset === item ? 'bg-violet-600 text-white' : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {item}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="min-h-[36px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center gap-1"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setWireframe((w) => !w)}
              className={`min-h-[36px] px-2.5 rounded-lg inline-flex items-center gap-1 ${
                wireframe ? 'bg-violet-600 text-white' : 'bg-white/10 hover:bg-white/20'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => resetTriggerRef.current?.()}
              className="min-h-[36px] px-2.5 rounded-lg bg-white/10 hover:bg-white/20 inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
