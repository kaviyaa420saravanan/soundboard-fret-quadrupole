const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const ui = {
  runState: document.getElementById("runState"),
  startBtn: document.getElementById("startBtn"),
  pauseBtn: document.getElementById("pauseBtn"),
  pauseIcon: document.getElementById("pauseIcon"),
  chargeText: document.getElementById("chargeText"),
  batteryFill1: document.getElementById("batteryFill1"),
  batteryFill2: document.getElementById("batteryFill2"),
  speedText: document.getElementById("speedText"),
  scoreText: document.getElementById("scoreText"),
  tensionText: document.getElementById("tensionText"),
  fieldStatus: document.getElementById("fieldStatus"),
  fieldAngle: document.getElementById("fieldAngle"),
  sectorText: document.getElementById("sectorText"),
  nextPole: document.getElementById("nextPole"),
  levelText: document.getElementById("levelText")
};

let state = "ready";
let currentLevel = 1;
let fieldIndex = 0;
let fieldAngle = 0;
let score = 0;
let sector = 1;
let charge = 100;
let lastTime = 0;
let dash = false;
let dashCooldown = 0;
let tension = 0;
let shake = 0;
let alternateCombo = 0;
let lastFieldIndex = -1;
let pendingLevel = null;
let pointerTarget = null;

const keys = {};
const player = { x: 380, y: 430, vx: 0, vy: 0, radius: 8 };
let ions = [];
let obstacles = [];
let particles = [];

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(320, Math.floor(rect.width * devicePixelRatio));
  canvas.height = Math.max(420, Math.floor(rect.height * devicePixelRatio));
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  player.x = Math.min(player.x, rect.width - 20);
  player.y = Math.min(player.y, rect.height - 20);
}

function trackY(x, t) {
  const w = canvas.clientWidth;
  return 260 + Math.sin((x / w) * Math.PI * 3.2 + t * 0.5) * 105 +
    Math.sin((x / w) * Math.PI * 7.2) * 25;
}

function resetRun() {
  score = 0;
  sector = 1;
  charge = 100;
  tension = 0;
  player.x = canvas.clientWidth * 0.5;
  player.y = canvas.clientHeight - 70;
  player.vx = 0;
  player.vy = 0;
  ions = [];
  obstacles = [];
  particles = [];
  alternateCombo = 0;
  lastFieldIndex = -1;
  ui.nextPole.textContent = ["A", "S", "D", "F"][1];
  const ionCount = currentLevel === 1 ? 6 : 10;
  const spacing = currentLevel === 1 ? 78 : 62;
  for (let i = 0; i < ionCount; i++) {
    spawnIon(canvas.clientHeight - 100 - i * spacing);
  }
  const obstacleCount = currentLevel === 1 ? 2 : 7;
  for (let i = 0; i < obstacleCount; i++) {
    spawnObstacle(canvas.clientHeight - 120 - i * (currentLevel === 1 ? 150 : 76));
  }
  updateUI();
}

function spawnIon(y) {
  const w = canvas.clientWidth;
  const x = w * (0.25 + Math.random() * 0.5);
  ions.push({ x, y, phase: Math.random() * 6.28, collected: false });
}

function spawnObstacle(y) {
  const w = canvas.clientWidth;
  const x = w * (0.18 + Math.random() * 0.64);
  obstacles.push({
    x,
    baseX: x,
    wobble: Math.random() * 6.28,
    y,
    width: 36 + Math.random() * 28,
    phase: Math.random() * 6.28
  });
}

function startRun(level = currentLevel) {
  currentLevel = level;
  pendingLevel = null;
  resizeCanvas();
  resetRun();
  state = "running";
  ui.runState.classList.add("hidden");
  lastTime = performance.now();
  requestAnimationFrame(loop);
}

function endRun(won) {
  state = "ended";
  pendingLevel = won && currentLevel === 1 ? 2 : null;
  ui.runState.querySelector(".eyebrow").textContent = won ? "CHANNEL COMPLETE" : "SIGNAL LOST";
  ui.runState.querySelector("h2").innerHTML = won
    ? (currentLevel === 1 ? "LEVEL 1<br />CLEARED" : "ROUTE<br />CLEARED")
    : "TENSION<br />BLOCKED";
  ui.runState.querySelector("p").textContent = won
    ? (currentLevel === 1
      ? "Guided run complete. Level 2 adds dissonant tension."
      : `${score} ions focused across ${sector} sectors`)
    : `Focused ${score} ions before the route locked`;
  ui.startBtn.innerHTML = pendingLevel ? "PLAY LEVEL 2 <span>→</span>" : "RUN AGAIN <span>→</span>";
  ui.runState.classList.remove("hidden");
}

function togglePause() {
  if (state === "running") {
    state = "paused";
    ui.pauseIcon.textContent = "▶";
    ui.runState.querySelector(".eyebrow").textContent = "SYSTEM HOLD";
    ui.runState.querySelector("h2").innerHTML = "RUN<br />PAUSED";
    ui.runState.querySelector("p").textContent = "Field output suspended";
    ui.startBtn.innerHTML = "RESUME <span>→</span>";
    ui.runState.classList.remove("hidden");
  } else if (state === "paused") {
    state = "running";
    ui.pauseIcon.textContent = "Ⅱ";
    ui.runState.classList.add("hidden");
    lastTime = performance.now();
  }
}

function setField(index) {
  if (state === "running") {
    if (index === lastFieldIndex) {
      alternateCombo = 0;
      tension = Math.min(100, tension + 9);
      shake = 3;
    } else {
      alternateCombo = Math.min(99, alternateCombo + 1);
      tension = Math.max(0, tension - 2);
    }
  }
  lastFieldIndex = index;
  fieldIndex = index;
  fieldAngle = index * 90;
  document.querySelectorAll(".field-key").forEach((key, i) => key.classList.toggle("active", i === index));
  ui.fieldAngle.textContent = `${fieldAngle}°`;
  document.querySelector(".dial-line").style.transform = `rotate(${fieldAngle}deg)`;
  ui.fieldStatus.textContent = ["STABLE", "POLAR", "SHIFTING", "STABLE"][index];
  ui.nextPole.textContent = ["A", "S", "D", "F"][(index + 1) % 4];
}

function loop(time) {
  if (state !== "running") return;
  const dt = Math.min((time - lastTime) / 1000, 0.033);
  lastTime = time;
  update(dt);
  draw(time / 1000);
  requestAnimationFrame(loop);
}

function update(dt) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const left = keys.ArrowLeft || keys.a;
  const right = keys.ArrowRight || keys.d;
  const up = keys.ArrowUp || keys.w;
  const down = keys.ArrowDown || keys.s;

  let steer = (right ? 1 : 0) - (left ? 1 : 0);
  let vertical = (down ? 1 : 0) - (up ? 1 : 0);
  if (pointerTarget) {
    const dx = pointerTarget.x - player.x;
    const dy = pointerTarget.y - player.y;
    steer = Math.abs(dx) > 8 ? Math.sign(dx) : 0;
    vertical = Math.abs(dy) > 8 ? Math.sign(dy) : 0;
  }
  dash = (keys.shift) && charge > 4 && dashCooldown <= 0;
  const speed = dash ? 210 : 125;

  if (dash) {
    charge = Math.max(0, charge - 18 * dt);
    shake = 2;
  } else {
    charge = Math.min(100, charge + 5.5 * dt);
  }
  dashCooldown = Math.max(0, dashCooldown - dt);

  player.vx += steer * speed * dt * 5.5;
  player.vy += (vertical - 0.12) * speed * dt * 3.8;
  player.vx *= 0.88;
  player.vy *= 0.94;
  player.x = Math.max(24, Math.min(w - 24, player.x + player.vx * dt));
  player.y = Math.max(55, Math.min(h - 24, player.y + player.vy * dt));

  const trackCenter = trackY(player.x, 0);
  const distance = player.y - trackCenter;
  if (Math.abs(distance) > 115) {
    tension = Math.min(100, tension + (currentLevel === 2 ? 52 : 28) * dt);
  } else {
    tension = Math.max(0, tension - 12 * dt);
  }

  for (const ion of ions) {
    if (!ion.collected) {
      const dx = player.x - ion.x;
      const dy = player.y - ion.y;
      if (dx * dx + dy * dy < 18 * 18) {
        ion.collected = true;
        score++;
        tension = Math.max(0, tension - 8);
        for (let i = 0; i < 8; i++) {
          particles.push({ x: ion.x, y: ion.y, vx: (Math.random()-.5)*90, vy:(Math.random()-0.5)*90, life:1 });
        }
      }
    }
  }

  for (const block of obstacles) {
    if (currentLevel === 2) {
      block.wobble += dt * 1.8;
      block.x = block.baseX + Math.sin(block.wobble) * 34;
    }
    const dx = player.x - block.x;
    const dy = player.y - block.y;
    if (Math.abs(dx) < block.width * 0.5 + player.radius && Math.abs(dy) < 12 + player.radius) {
      tension = Math.min(100, tension + (currentLevel === 2 ? 50 : 28) * dt);
      player.vx *= -0.55;
      shake = 5;
    }
  }

  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt * 1.8;
  }
  particles = particles.filter(p => p.life > 0);

  if (tension >= 100) endRun(false);
  const sectorTargets = currentLevel === 1 ? [2, 4, 6] : [3, 6, 10];
  sector = Math.min(4, sectorTargets.filter(target => score >= target).length + 1);
  if (score >= (currentLevel === 1 ? 6 : 10)) endRun(true);

  shake *= 0.84;
  updateUI();
}

function updateUI() {
  ui.levelText.textContent = `0${currentLevel}`;
  ui.chargeText.textContent = `${Math.round(charge)}%`;
  ui.batteryFill1.style.width = `${charge}%`;
  ui.batteryFill2.style.width = `${Math.max(0, charge - 18)}%`;
  ui.speedText.textContent = ((dash ? 4.8 : 2.4) + Math.abs(player.vx) / 100).toFixed(1);
  ui.scoreText.textContent = String(score).padStart(3, "0");
  ui.tensionText.textContent = tension > 70 ? "HIGH" : tension > 35 ? "MED" : "LOW";
  ui.sectorText.textContent = `0${sector} / 04`;
  document.querySelectorAll(".string-meter i").forEach((bar, i) =>
    bar.classList.toggle("hot", tension > i * 12));
}

function draw(time) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  ctx.clearRect(0, 0, w, h);

  ctx.save();
  ctx.translate((Math.random()-.5)*shake, (Math.random()-.5)*shake);

  ctx.strokeStyle = "rgba(27,27,24,.14)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.moveTo(-20, i * h / 6);
    ctx.bezierCurveTo(w*.25, i*h/6-35, w*.75, i*h/6+35, w+20, i*h/6);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.moveTo(-20, trackY(-20, time));
  for (let x = -20; x <= w + 20; x += 12) {
    ctx.lineTo(x, trackY(x, time));
  }
  ctx.strokeStyle = "rgba(217,93,43,.42)";
  ctx.lineWidth = 18;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-20, trackY(-20, time));
  for (let x = -20; x <= w + 20; x += 12) {
    ctx.lineTo(x, trackY(x, time));
  }
  ctx.strokeStyle = "rgba(233,230,220,.95)";
  ctx.lineWidth = 10;
  ctx.stroke();

  ctx.setLineDash([5, 10]);
  ctx.beginPath();
  ctx.moveTo(-20, trackY(-20, time));
  for (let x = -20; x <= w + 20; x += 12) ctx.lineTo(x, trackY(x, time));
  ctx.strokeStyle = "rgba(27,27,24,.26)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([]);

  for (const ion of ions) {
    if (ion.collected) continue;
    ion.phase += 0.02;
    const bob = Math.sin(ion.phase) * 4;
    ctx.beginPath();
    ctx.arc(ion.x, ion.y + bob, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#d95d2b";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ion.x, ion.y + bob, 13, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(217,93,43,.24)";
    ctx.stroke();
  }

  for (const block of obstacles) {
    ctx.save();
    ctx.translate(block.x, block.y);
    ctx.rotate(Math.sin(time + block.phase) * 0.08);
    ctx.fillStyle = "#292924";
    ctx.fillRect(-block.width/2, -8, block.width, 16);
    ctx.fillStyle = "#d95d2b";
    ctx.fillRect(-block.width/2 + 5, -3, 5, 6);
    ctx.restore();
  }

  for (const p of particles) {
    ctx.globalAlpha = p.life;
    ctx.fillStyle = "#d95d2b";
    ctx.fillRect(p.x-1.5, p.y-1.5, 3, 3);
  }
  ctx.globalAlpha = 1;

  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.rotate(fieldAngle * Math.PI / 180);
  ctx.strokeStyle = "#1b1b18";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-14, 0); ctx.lineTo(14, 0);
  ctx.moveTo(0, -14); ctx.lineTo(0, 14);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, Math.PI * 2);
  ctx.fillStyle = "#e9e6dc";
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#d95d2b";
  ctx.beginPath();
  ctx.arc(0, 0, 3.5, 0, Math.PI*2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

window.addEventListener("keydown", event => {
  const key = event.key.toLowerCase();
  if (["arrowleft","arrowright","arrowup","arrowdown","shift"," ","a","s","d","f","w"].includes(key)) {
    event.preventDefault();
  }
  keys[event.key] = true;
  keys[key] = true;
  if (key === "shift") keys.shift = true;
  if (key === "a") setField(0);
  if (key === "s") setField(1);
  if (key === "d") setField(2);
  if (key === "f") setField(3);
  if (event.key === " ") {
    if (state === "ready" || state === "ended") startRun();
  }
});
window.addEventListener("keyup", event => {
  const key = event.key.toLowerCase();
  keys[event.key] = false;
  keys[key] = false;
  if (key === "shift") keys.shift = false;
});

document.querySelectorAll(".field-key").forEach((key, i) => {
  key.addEventListener("click", () => setField(i));
});
ui.startBtn.addEventListener("click", () => {
  if (state === "paused") togglePause();
  else if (pendingLevel) startRun(pendingLevel);
  else startRun(currentLevel);
});
ui.pauseBtn.addEventListener("click", () => {
  if (state === "running" || state === "paused") togglePause();
});

document.querySelectorAll(".level-btn").forEach(button => {
  button.addEventListener("click", () => {
    const level = Number(button.dataset.level);
    currentLevel = level;
    document.querySelectorAll(".level-btn").forEach(item =>
      item.classList.toggle("active", item === button));
    ui.levelText.textContent = `0${level}`;
  });
});

canvas.addEventListener("pointerdown", event => {
  if (state !== "running") return;
  const rect = canvas.getBoundingClientRect();
  pointerTarget = {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  };
});

canvas.addEventListener("pointermove", event => {
  if (state !== "running" || event.buttons === 0) return;
  const rect = canvas.getBoundingClientRect();
  pointerTarget = {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  };
});

canvas.addEventListener("pointerup", () => {
  pointerTarget = null;
});

window.addEventListener("resize", resizeCanvas);
resizeCanvas();
resetRun();
draw(0);
