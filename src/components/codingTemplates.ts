export type EditorFileKey = 'index.html' | 'styles.css' | 'app.js' | 'main.py';

export interface WorkspaceFiles {
  'index.html': string;
  'styles.css': string;
  'app.js': string;
  'main.py': string;
}

export type CodingTask =
  | 'web'
  | 'game'
  | '3d-scene'
  | 'app-plan'
  | 'python'
  | 'explain'
  | 'debug';

export interface CodingTemplate {
  id: string;
  title: string;
  titleHi: string;
  taskType: CodingTask;
  categoryLabel: string;
  description: string;
  descriptionHi: string;
  defaultFile: EditorFileKey;
  files: WorkspaceFiles;
  blueprintMarkdown?: string;
}

export const CODING_TEMPLATES: CodingTemplate[] = [
  {
    id: 'website-saas',
    title: 'Modern SaaS Landing',
    titleHi: 'आधुनिक SaaS वेबसाइट',
    taskType: 'web',
    categoryLabel: 'Website',
    description: 'Responsive landing page with interactive feature switcher & theme pulse.',
    descriptionHi: 'इंटरैक्टिव कार्ड और मोबाइल-रेस्पॉन्सिव लेआउट के साथ आधुनिक वेबसाइट।',
    defaultFile: 'index.html',
    files: {
      'index.html': `<main class="shell">
  <header class="topbar">
    <span class="brand">AAYUSH STUDIO</span>
    <button id="themeBtn" class="btn-outline" type="button">Accent Glow</button>
  </header>

  <section class="hero">
    <h1>Build Fast Web Apps & Games</h1>
    <p>Edit HTML, CSS, JS or Python live in the sandbox and preview across Android mobile and desktop screens.</p>
    <div class="actions">
      <button id="countBtn" class="btn-primary" type="button">Launch Counter: 0</button>
      <button id="logBtn" class="btn-outline" type="button">Test Console</button>
    </div>
  </section>

  <section class="cards">
    <article class="card">
      <h3>Responsive UI</h3>
      <p>Adapts automatically from 390px Android screens to desktop monitors.</p>
    </article>
    <article class="card">
      <h3>Safe Sandbox</h3>
      <p>Runs inside an isolated preview iframe with real console & error capture.</p>
    </article>
  </section>
</main>`,
      'styles.css': `:root {
  --bg: #080710;
  --panel: #131024;
  --accent: #7c3aed;
  --text: #f5f3ff;
  --muted: #a1a1aa;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: system-ui, -apple-system, sans-serif;
  background: var(--bg);
  color: var(--text);
  min-height: 100vh;
}
.shell {
  max-width: 780px;
  margin: 0 auto;
  padding: 20px 16px 32px;
}
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 24px;
}
.brand {
  font-weight: 800;
  letter-spacing: 0.08em;
  font-size: 13px;
  color: #c4b5fd;
}
.hero {
  background: var(--panel);
  border: 1px solid rgba(139, 92, 246, 0.35);
  border-radius: 18px;
  padding: 24px;
}
.hero h1 { margin: 0 0 10px; font-size: clamp(22px, 4vw, 32px); }
.hero p { margin: 0 0 18px; color: var(--muted); line-height: 1.5; font-size: 14px; }
.actions { display: flex; flex-wrap: wrap; gap: 10px; }
button {
  min-height: 44px;
  padding: 0 16px;
  border-radius: 12px;
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
}
.btn-primary {
  background: var(--accent);
  color: #fff;
  border: 0;
}
.btn-outline {
  background: rgba(255, 255, 255, 0.05);
  color: var(--text);
  border: 1px solid rgba(255, 255, 255, 0.16);
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 12px;
  margin-top: 16px;
}
.card {
  background: #0f0c1d;
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 14px;
  padding: 16px;
}
.card h3 { margin: 0 0 6px; font-size: 15px; }
.card p { margin: 0; color: var(--muted); font-size: 13px; line-height: 1.45; }`,
      'app.js': `let clicks = 0;
const countBtn = document.getElementById('countBtn');
const logBtn = document.getElementById('logBtn');
const themeBtn = document.getElementById('themeBtn');

countBtn?.addEventListener('click', () => {
  clicks += 1;
  countBtn.textContent = \`Launch Counter: \${clicks}\`;
  console.log('Counter updated:', clicks);
});

logBtn?.addEventListener('click', () => {
  console.log('AAYUSH Sandbox heartbeat OK');
  console.warn('Sample warning check inside console panel');
});

let altAccent = false;
themeBtn?.addEventListener('click', () => {
  altAccent = !altAccent;
  document.documentElement.style.setProperty('--accent', altAccent ? '#9333ea' : '#7c3aed');
});`,
      'main.py': `"""AAYUSH AI Python 3 Workspace Starter."""
from dataclasses import dataclass
from typing import List


@dataclass
class TaskItem:
    title: str
    priority: int
    done: bool = False


def summarize_tasks(tasks: List[TaskItem]) -> dict:
    completed = [t.title for t in tasks if t.done]
    pending = [t.title for t in tasks if not t.done]
    return {
        "total": len(tasks),
        "completed_count": len(completed),
        "pending_titles": pending,
    }


if __name__ == "__main__":
    items = [
        TaskItem("Design mobile viewport", 1, True),
        TaskItem("Wire Coding AI debugger", 2, False),
    ]
    print(summarize_tasks(items))
`,
    },
  },
  {
    id: 'game-2d-shooter',
    title: '2D Neon Space Dodger',
    titleHi: '2D स्पेस डॉजर गेम',
    taskType: 'game',
    categoryLabel: '2D Game',
    description: 'HTML5 Canvas 2D arcade game with keyboard & Android on-screen touch controls.',
    descriptionHi: 'कीबोर्ड और एंड्रॉइड टच कंट्रोल के साथ HTML5 कैनवास 2D आर्केड गेम।',
    defaultFile: 'app.js',
    files: {
      'index.html': `<div class="game-wrap">
  <div class="hud">
    <span id="scoreText">Score: 0</span>
    <span id="hpText">Shield: 3</span>
    <button id="restartBtn" type="button">Restart</button>
  </div>
  <canvas id="gameCanvas" width="360" height="420"></canvas>
  <div class="touch-pad">
    <button id="leftBtn" type="button" aria-label="Move Left">◀ Left</button>
    <button id="fireBtn" type="button" aria-label="Fire Pulse">⚡ Pulse</button>
    <button id="rightBtn" type="button" aria-label="Move Right">Right ▶</button>
  </div>
</div>`,
      'styles.css': `* { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
body {
  margin: 0;
  background: #070510;
  color: #f5f3ff;
  font-family: system-ui, sans-serif;
  display: flex;
  justify-content: center;
  padding: 10px;
}
.game-wrap { width: 100%; max-width: 390px; display: flex; flex-direction: column; gap: 10px; }
.hud {
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: #141026;
  border: 1px solid #4c1d95;
  border-radius: 12px;
  padding: 8px 12px;
  font-size: 13px;
  font-weight: 700;
}
.hud button {
  min-height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border: 0;
  background: #7c3aed;
  color: #fff;
  font-weight: 700;
  cursor: pointer;
}
canvas {
  width: 100%;
  height: auto;
  border-radius: 14px;
  border: 1px solid rgba(167, 139, 250, 0.35);
  background: #05030b;
  touch-action: none;
}
.touch-pad {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 8px;
}
.touch-pad button {
  min-height: 48px;
  border-radius: 12px;
  border: 1px solid rgba(167, 139, 250, 0.4);
  background: #1b1534;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
}
.touch-pad button:active { background: #7c3aed; }`,
      'app.js': `const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('scoreText');
const hpEl = document.getElementById('hpText');
const restartBtn = document.getElementById('restartBtn');

const keys = { left: false, right: false };
let ship = { x: 180, y: 375, r: 14 };
let bullets = [];
let meteors = [];
let score = 0;
let shield = 3;
let gameOver = false;
let spawnTimer = 0;

function resetGame() {
  ship = { x: 180, y: 375, r: 14 };
  bullets = [];
  meteors = [];
  score = 0;
  shield = 3;
  gameOver = false;
  updateHud();
}

function updateHud() {
  if (scoreEl) scoreEl.textContent = \`Score: \${score}\`;
  if (hpEl) hpEl.textContent = gameOver ? 'GAME OVER' : \`Shield: \${shield}\`;
}

function shoot() {
  if (gameOver) return;
  bullets.push({ x: ship.x, y: ship.y - 16, vy: -7 });
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = true;
  if (e.key === 'ArrowRight' || e.key === 'd') keys.right = true;
  if (e.key === ' ' || e.key === 'ArrowUp') shoot();
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'ArrowLeft' || e.key === 'a') keys.left = false;
  if (e.key === 'ArrowRight' || e.key === 'd') keys.right = false;
});

function bindHold(id, prop) {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('pointerdown', () => { keys[prop] = true; });
  el.addEventListener('pointerup', () => { keys[prop] = false; });
  el.addEventListener('pointerleave', () => { keys[prop] = false; });
}
bindHold('leftBtn', 'left');
bindHold('rightBtn', 'right');
document.getElementById('fireBtn')?.addEventListener('pointerdown', shoot);
restartBtn?.addEventListener('click', resetGame);

function loop() {
  ctx.fillStyle = '#05030b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (!gameOver) {
    if (keys.left) ship.x = Math.max(20, ship.x - 4.5);
    if (keys.right) ship.x = Math.min(canvas.width - 20, ship.x + 4.5);

    spawnTimer += 1;
    if (spawnTimer > 34) {
      spawnTimer = 0;
      meteors.push({ x: 20 + Math.random() * (canvas.width - 40), y: -15, r: 12 + Math.random() * 8, vy: 2.2 + Math.min(3, score / 40) });
    }

    bullets = bullets.filter((b) => {
      b.y += b.vy;
      return b.y > -10;
    });

    for (let i = meteors.length - 1; i >= 0; i--) {
      const m = meteors[i];
      m.y += m.vy;

      for (let j = bullets.length - 1; j >= 0; j--) {
        const b = bullets[j];
        if (Math.hypot(m.x - b.x, m.y - b.y) < m.r + 5) {
          meteors.splice(i, 1);
          bullets.splice(j, 1);
          score += 10;
          updateHud();
          break;
        }
      }

      if (!meteors[i]) continue;
      if (Math.hypot(m.x - ship.x, m.y - ship.y) < m.r + ship.r) {
        meteors.splice(i, 1);
        shield -= 1;
        if (shield <= 0) gameOver = true;
        updateHud();
      } else if (m.y > canvas.height + 20) {
        meteors.splice(i, 1);
      }
    }
  }

  // Draw ship
  ctx.fillStyle = '#8b5cf6';
  ctx.beginPath();
  ctx.moveTo(ship.x, ship.y - 16);
  ctx.lineTo(ship.x - 14, ship.y + 12);
  ctx.lineTo(ship.x + 14, ship.y + 12);
  ctx.closePath();
  ctx.fill();

  // Draw bullets
  ctx.fillStyle = '#34d399';
  bullets.forEach((b) => ctx.fillRect(b.x - 2, b.y - 8, 4, 10));

  // Draw meteors
  ctx.fillStyle = '#f43f5e';
  meteors.forEach((m) => {
    ctx.beginPath();
    ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
    ctx.fill();
  });

  if (gameOver) {
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(0, 150, canvas.width, 100);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText('GAME OVER — Tap Restart', canvas.width / 2, 206);
  }

  requestAnimationFrame(loop);
}

resetGame();
loop();`,
      'main.py': `# Optional Python high-score tracker helper for your 2D game backend
scores = [120, 240, 90]
print("Top score:", max(scores))
`,
    },
  },
  {
    id: 'game-2d-snake',
    title: '2D Touch Snake Grid',
    titleHi: '2D टच स्नेक गेम',
    taskType: 'game',
    categoryLabel: '2D Game',
    description: 'Classic grid snake game playable with swipe/D-pad buttons on Android & desktop keys.',
    descriptionHi: 'एंड्रॉइड D-पैड बटन और कीबोर्ड से चलने वाला क्लासिक स्नेक गेम।',
    defaultFile: 'app.js',
    files: {
      'index.html': `<div class="wrap">
  <div class="bar">
    <span id="snakeScore">Score: 0</span>
    <button id="resetSnake" type="button">New Game</button>
  </div>
  <canvas id="snakeCanvas" width="320" height="320"></canvas>
  <div class="dpad">
    <div></div><button data-dir="U" type="button">▲</button><div></div>
    <button data-dir="L" type="button">◀</button><button data-dir="D" type="button">▼</button><button data-dir="R" type="button">▶</button>
  </div>
</div>`,
      'styles.css': `body { margin: 0; background: #090714; color: #fff; font-family: system-ui, sans-serif; display: flex; justify-content: center; padding: 12px; }
.wrap { width: 100%; max-width: 340px; display: flex; flex-direction: column; gap: 10px; }
.bar { display: flex; justify-content: space-between; align-items: center; background: #141026; padding: 8px 12px; border-radius: 12px; border: 1px solid #4c1d95; font-weight: 700; font-size: 13px; }
.bar button { min-height: 36px; border: 0; border-radius: 8px; background: #7c3aed; color: #fff; padding: 0 12px; font-weight: 700; cursor: pointer; }
canvas { width: 100%; border-radius: 12px; border: 1px solid rgba(139,92,246,0.4); background: #05030b; }
.dpad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; max-width: 220px; margin: 0 auto; width: 100%; }
.dpad button { min-height: 46px; border-radius: 12px; border: 1px solid rgba(167,139,250,0.4); background: #1a1432; color: #fff; font-size: 16px; cursor: pointer; }
.dpad button:active { background: #7c3aed; }`,
      'app.js': `const c = document.getElementById('snakeCanvas');
const ctx = c.getContext('2d');
const scoreEl = document.getElementById('snakeScore');
const cell = 16;
const cells = c.width / cell;

let snake = [{ x: 10, y: 10 }];
let dir = { x: 1, y: 0 };
let food = { x: 14, y: 10 };
let score = 0;
let alive = true;

function spawnFood() {
  food = {
    x: Math.floor(Math.random() * cells),
    y: Math.floor(Math.random() * cells),
  };
}

function reset() {
  snake = [{ x: 10, y: 10 }];
  dir = { x: 1, y: 0 };
  score = 0;
  alive = true;
  spawnFood();
  if (scoreEl) scoreEl.textContent = 'Score: 0';
}

function setDir(code) {
  if (code === 'U' && dir.y !== 1) dir = { x: 0, y: -1 };
  if (code === 'D' && dir.y !== -1) dir = { x: 0, y: 1 };
  if (code === 'L' && dir.x !== 1) dir = { x: -1, y: 0 };
  if (code === 'R' && dir.x !== -1) dir = { x: 1, y: 0 };
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' || e.key === 'w') setDir('U');
  if (e.key === 'ArrowDown' || e.key === 's') setDir('D');
  if (e.key === 'ArrowLeft' || e.key === 'a') setDir('L');
  if (e.key === 'ArrowRight' || e.key === 'd') setDir('R');
});

document.querySelectorAll('[data-dir]').forEach((btn) => {
  btn.addEventListener('pointerdown', () => setDir(btn.getAttribute('data-dir')));
});
document.getElementById('resetSnake')?.addEventListener('click', reset);

setInterval(() => {
  if (alive) {
    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
    if (
      head.x < 0 || head.y < 0 || head.x >= cells || head.y >= cells ||
      snake.some((s) => s.x === head.x && s.y === head.y)
    ) {
      alive = false;
      if (scoreEl) scoreEl.textContent = \`Game Over · Score: \${score}\`;
    } else {
      snake.unshift(head);
      if (head.x === food.x && head.y === food.y) {
        score += 10;
        if (scoreEl) scoreEl.textContent = \`Score: \${score}\`;
        spawnFood();
      } else {
        snake.pop();
      }
    }
  }

  ctx.fillStyle = '#05030b';
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.fillStyle = '#34d399';
  ctx.fillRect(food.x * cell + 2, food.y * cell + 2, cell - 4, cell - 4);

  snake.forEach((seg, idx) => {
    ctx.fillStyle = idx === 0 ? '#a78bfa' : '#7c3aed';
    ctx.fillRect(seg.x * cell + 1, seg.y * cell + 1, cell - 2, cell - 2);
  });
}, 145);`,
      'main.py': `# Grid helper utility
print("2D Snake Grid size: 20x20")
`,
    },
  },
  {
    id: 'website-portfolio',
    title: 'Developer Portfolio',
    titleHi: 'डेवलपर पोर्टफोलियो',
    taskType: 'web',
    categoryLabel: 'Website',
    description: 'Clean creator & developer portfolio with filterable project showcase.',
    descriptionHi: 'प्रोजेक्ट फ़िल्टर और संपर्क कार्ड के साथ डेवलपर पोर्टफोलियो।',
    defaultFile: 'index.html',
    files: {
      'index.html': `<section class="portfolio">
  <div class="intro">
    <h1>Aarav · Full-Stack & Game Developer</h1>
    <p>Building fast web apps, AI workflows, and Android-friendly 2D/3D browser experiences.</p>
  </div>
  <div class="filters">
    <button class="filter active" data-cat="all" type="button">All</button>
    <button class="filter" data-cat="web" type="button">Web Apps</button>
    <button class="filter" data-cat="game" type="button">Games</button>
  </div>
  <div class="grid" id="projGrid"></div>
</section>`,
      'styles.css': `body { margin: 0; font-family: system-ui, sans-serif; background: #090812; color: #f8fafc; padding: 20px; }
.portfolio { max-width: 720px; margin: 0 auto; }
.intro h1 { margin: 0 0 8px; font-size: 24px; }
.intro p { margin: 0 0 16px; color: #94a3b8; font-size: 14px; }
.filters { display: flex; gap: 8px; margin-bottom: 16px; }
.filter { min-height: 40px; padding: 0 14px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.14); background: #141124; color: #cbd5e1; font-weight: 600; cursor: pointer; }
.filter.active { background: #7c3aed; color: #fff; border-color: #7c3aed; }
.grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; }
.item { background: #131022; border: 1px solid rgba(139,92,246,0.3); border-radius: 14px; padding: 16px; }
.item small { color: #a78bfa; text-transform: uppercase; font-weight: 700; }
.item h3 { margin: 6px 0; font-size: 15px; }
.item p { margin: 0; color: #94a3b8; font-size: 13px; }`,
      'app.js': `const projects = [
  { title: 'Pulse Commerce UI', cat: 'web', desc: 'Responsive storefront with instant cart.' },
  { title: 'Cyber Rover 3D', cat: 'game', desc: 'Three.js obstacle runner for desktop & touch.' },
  { title: 'Invoice Flow', cat: 'web', desc: 'Lightweight PDF & tax calculator app.' },
];

const grid = document.getElementById('projGrid');
function render(cat) {
  if (!grid) return;
  const list = cat === 'all' ? projects : projects.filter((p) => p.cat === cat);
  grid.innerHTML = list.map((p) => \`<article class="item"><small>\${p.cat}</small><h3>\${p.title}</h3><p>\${p.desc}</p></article>\`).join('');
}
document.querySelectorAll('.filter').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filter').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    render(btn.getAttribute('data-cat') || 'all');
  });
});
render('all');`,
      'main.py': `projects = ["Pulse Commerce UI", "Cyber Rover 3D", "Invoice Flow"]
print("Portfolio items:", len(projects))
`,
    },
  },
  {
    id: 'python-cli',
    title: 'Python 3 Data Analyzer',
    titleHi: 'Python 3 डेटा एनालाइज़र',
    taskType: 'python',
    categoryLabel: 'Python',
    description: 'Clean Python 3 script with dataclasses, validation, and CLI entrypoint.',
    descriptionHi: 'डेटाक्लास और इनपुट जांच के साथ साफ़ Python 3 कोड स्टार्टर।',
    defaultFile: 'main.py',
    files: {
      'index.html': `<div class="py-card"><h2>Python Workspace Active</h2><p>Edit <code>main.py</code>, run static syntax inspection, or click Generate/Explain/Debug with Coding AI.</p></div>`,
      'styles.css': `body { margin: 0; background: #090812; color: #f5f3ff; font-family: system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; padding: 16px; }
.py-card { max-width: 440px; padding: 22px; border-radius: 16px; background: #131024; border: 1px solid #4c1d95; }`,
      'app.js': `console.log('Switch to the main.py tab to inspect or generate Python 3 code.');`,
      'main.py': `"""Sales & Telemetry Analyzer in Python 3."""
from statistics import mean
from typing import Dict, List


def compute_metrics(records: List[Dict[str, float]]) -> Dict[str, float]:
    if not records:
        return {"count": 0, "total": 0.0, "average": 0.0}

    amounts = [float(item.get("amount", 0.0)) for item in records]
    return {
        "count": len(amounts),
        "total": round(sum(amounts), 2),
        "average": round(mean(amounts), 2),
    }


if __name__ == "__main__":
    sample = [
        {"name": "Pro Plan", "amount": 499.0},
        {"name": "Starter Pack", "amount": 199.0},
        {"name": "Addon Kit", "amount": 149.5},
    ]
    print("Report:", compute_metrics(sample))
`,
    },
  },
];

export interface PythonCheckIssue {
  line: number;
  severity: 'error' | 'warning' | 'info';
  messageEn: string;
  messageHi: string;
}

/**
 * Honest static syntax & structure inspector for Python code in the browser.
 * Never simulates fake stdout.
 */
export function analyzePythonSyntax(code: string): PythonCheckIssue[] {
  const issues: PythonCheckIssue[] = [];
  const lines = code.split('\n');
  const bracketStack: Array<{ ch: string; line: number }> = [];
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  const closing: Record<string, string> = { ')': '(', ']': '[', '}': '{' };

  let hasTabs = false;
  let hasSpaces = false;

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const indentMatch = rawLine.match(/^([ \t]+)/);
    if (indentMatch) {
      if (indentMatch[1].includes('\t')) hasTabs = true;
      if (indentMatch[1].includes(' ')) hasSpaces = true;
    }

    const stripped = rawLine.trim();
    if (!stripped || stripped.startsWith('#')) return;

    if (
      /^(def|class|if|elif|else|for|while|try|except|finally|with)\b/.test(stripped) &&
      !stripped.endsWith(':') &&
      !stripped.includes('#') &&
      !stripped.endsWith('\\') &&
      !stripped.endsWith('(') &&
      !stripped.endsWith('[')
    ) {
      issues.push({
        line: lineNum,
        severity: 'warning',
        messageEn: `Possible missing ':' at end of block header.`,
        messageHi: `लाइन ${lineNum} पर ब्लॉक हेडर के अंत में ':' की कमी हो सकती है।`,
      });
    }

    if (/\b(eval|exec|os\.system)\s*\(/.test(stripped)) {
      issues.push({
        line: lineNum,
        severity: 'warning',
        messageEn: `Avoid unsafe dynamic execution (${stripped.slice(0, 28)}...).`,
        messageHi: `असुरक्षित डायनामिक कोड निष्पादन (${stripped.slice(0, 24)}...) से बचें।`,
      });
    }

    let inSingle = false;
    let inDouble = false;
    let escaped = false;
    for (let i = 0; i < rawLine.length; i++) {
      const ch = rawLine[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (!inDouble && ch === "'") {
        inSingle = !inSingle;
        continue;
      }
      if (!inSingle && ch === '"') {
        inDouble = !inDouble;
        continue;
      }
      if (inSingle || inDouble) continue;
      if (ch === '#') break;
      if (pairs[ch]) bracketStack.push({ ch, line: lineNum });
      else if (closing[ch]) {
        const last = bracketStack.pop();
        if (!last || last.ch !== closing[ch]) {
          issues.push({
            line: lineNum,
            severity: 'error',
            messageEn: `Unmatched closing bracket '${ch}'.`,
            messageHi: `लाइन ${lineNum} पर अतिरिक्त या गलत ब्रैकेट '${ch}' है।`,
          });
        }
      }
    }
  });

  if (hasTabs && hasSpaces) {
    issues.push({
      line: 1,
      severity: 'warning',
      messageEn: 'Mixed tabs and spaces detected in indentation.',
      messageHi: 'इंडेंटेशन में Tab और Space दोनों मिले हैं; केवल 4 Space उपयोग करें।',
    });
  }

  for (const unclosed of bracketStack) {
    issues.push({
      line: unclosed.line,
      severity: 'error',
      messageEn: `Unclosed '${unclosed.ch}' opened on line ${unclosed.line}.`,
      messageHi: `लाइन ${unclosed.line} पर खुला '${unclosed.ch}' बंद नहीं किया गया है।`,
    });
  }

  if (issues.length === 0) {
    issues.push({
      line: 1,
      severity: 'info',
      messageEn: `Static check passed (${lines.length} lines). Browser sandbox runs HTML/CSS/JS; use AI Debug/Explain or export main.py to run locally in Python 3.`,
      messageHi: `स्टैटिक जांच सफल (${lines.length} लाइनें)। ब्राउज़र सैंडबॉक्स HTML/CSS/JS चलाता है; Python 3 में चलाने के लिए main.py डाउनलोड करें या AI से Debug/Explain करें।`,
    });
  }

  return issues;
}

export const CODING_GUIDE = {
  en: {
    badge: 'English Guide',
    title: 'How to use AAYUSH AI Coding Studio',
    steps: [
      {
        head: '1. Multi-File Syntax Editor & Full-Screen',
        body: 'Switch between index.html, styles.css, app.js, and main.py tabs with line numbers and syntax colors. Use Copy, Clear/Reset, Download File, or Full-Screen at any time.',
      },
      {
        head: '2. Live Sandbox & Android Mobile Preview',
        body: 'Preview runs safely inside an isolated sandbox iframe without parent-window access. Switch between Desktop, Tablet (768px), and Android Mobile (390px) viewports.',
      },
      {
        head: '3. 2D & 3D Game Development',
        body: 'Choose 2D Game Dev for HTML5 Canvas games with touch D-pads, or 3D Game Studio for the playable Three.js Cyber Rover Arena & 3D Asset Inspector.',
      },
      {
        head: '4. AI Generate, Explain, Debug & Blueprint',
        body: 'Runtime console errors are captured automatically in the Console panel. Click "Send Error to AI Debug" to diagnose and apply fixes, or switch to App Blueprint for architecture specs.',
      },
      {
        head: '5. Save, Reopen & Export Complete ZIP',
        body: 'Signed-in users can save projects to My Projects and reopen them directly from the "Saved Projects" drawer. Anyone can export individual files or the complete ZIP bundle.',
      },
    ],
  },
  hi: {
    badge: 'हिंदी गाइड',
    title: 'AAYUSH AI Coding Studio का उपयोग कैसे करें',
    steps: [
      {
        head: '1. मल्टी-फाइल सिंटैक्स एडिटर और फुल-स्क्रीन',
        body: 'लाइन नंबर और सिंटैक्स हाइलाइटिंग के साथ index.html, styles.css, app.js और main.py टैब में कोड लिखें। ऊपर से Copy, Clear/Reset, एकल फाइल Download या Full-Screen चुनें।',
      },
      {
        head: '2. सुरक्षित लाइव प्रीव्यू और Android मोबाइल व्यू',
        body: 'आपका HTML/CSS/JS कोड सुरक्षित sandbox iframe में चलता है। Desktop, Tablet (768px) और Android Phone (390px) बटन से मोबाइल रेस्पॉन्सिव जांच करें।',
      },
      {
        head: '3. 2D और 3D गेम डेवलपमेंट वर्कस्पेस',
        body: '2D Game Dev में टच कंट्रोल वाले कैनवास गेम बनाएं और 3D Game Studio में Three.js पर चलने वाला लाइव 3D Cyber Arena गेम व 3D मॉडल टेस्ट करें।',
      },
      {
        head: '4. AI कोड जनरेशन, समझाना और डिबगिंग',
        body: 'प्रीव्यू की सभी console.log और JavaScript त्रुटियां नीचे Console पैनल में दिखती हैं। त्रुटि ठीक करने के लिए "Send Error to AI Debug" दबाएं।',
      },
      {
        head: '5. प्रोजेक्ट सेव, दोबारा खोलना और ZIP एक्सपोर्ट',
        body: 'लॉग-इन यूजर "Save Project" से प्रोजेक्ट सेव कर सकते हैं और "Saved Projects" से वापस खोल सकते हैं। पूरा प्रोजेक्ट ZIP या अलग-अलग फाइल डाउनलोड करें।',
      },
    ],
  },
};
