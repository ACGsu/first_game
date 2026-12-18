(function () {
  'use strict';

  const E = window.GameEngine;
  const LEVELS = window.GAME_LEVELS;

  const TILE_SIZE = 56;
  const PAD = 28;

  let currentLevelIdx = 0;
  let difficulty = 'normal'; // 'easy' | 'normal' | 'hard'
  let mode = 'planning'; // 'planning' | 'running' | 'paused' | 'ended'
  let selectedTile = { x: 0, y: 0 };
  let playTimer = null;
  let playSpeedMs = 450;

  let dragState = null;
  let guideIndex = 0;
  const seenGuideLevels = new Set();

  const levelProgress = {};
  function getProgress(level) {
    if (!levelProgress[level.id]) {
      levelProgress[level.id] = {
        discovered: E.getInitialDiscovered(level),
        attempts: 0,
        clearedArrival: false,
        clearedDestruction: false
      };
    }
    return levelProgress[level.id];
  }

  let plan = { launchDir: 2, commands: {} };
  let sim = null;

  // DOM refs
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const levelTabsEl = document.getElementById('levelTabs');
  const levelTitleEl = document.getElementById('levelTitle');
  const levelSummaryEl = document.getElementById('levelSummary');
  const hoverBarEl = document.getElementById('hoverBar');
  const difficultyWrapEl = document.getElementById('difficultyWrap');
  const difficultySelectEl = document.getElementById('difficultySelect');
  const previewBadgeEl = document.getElementById('previewBadge');
  const turnBudgetBadgeEl = document.getElementById('turnBudgetBadge');
  const launchDirBadgeEl = document.getElementById('launchDirBadge');

  const btnLaunch = document.getElementById('btnLaunch');
  const btnPause = document.getElementById('btnPause');
  const btnStep = document.getElementById('btnStep');
  const btnReset = document.getElementById('btnReset');
  const btnResetFog = document.getElementById('btnResetFog');
  const speedToggleBtn = document.getElementById('speedToggleBtn');
  const logBoxEl = document.getElementById('logBox');
  const statusBannerEl = document.getElementById('statusBanner');

  const statHpEl = document.getElementById('statHp');
  const statShieldEl = document.getElementById('statShield');
  const statSpeedEl = document.getElementById('statSpeed');
  const statAccelEl = document.getElementById('statAccel');
  const statSailEl = document.getElementById('statSail');
  const statTickAttemptEl = document.getElementById('statTickAttempt');
  const bagCapLabelEl = document.getElementById('bagCapLabel');
  const bagSlotsEl = document.getElementById('bagSlots');
  const bagHintEl = document.getElementById('bagHint');

  const tileContextMenuEl = document.getElementById('tileContextMenu');

  // Guide Modal DOM
  const btnOpenGuide = document.getElementById('btnOpenGuide');
  const guideModalEl = document.getElementById('guideModal');
  const guideModalTitleEl = document.getElementById('guideModalTitle');
  const guideModalPageEl = document.getElementById('guideModalPage');
  const guideModalBodyEl = document.getElementById('guideModalBody');
  const guidePrevBtn = document.getElementById('guidePrevBtn');
  const guideNextBtn = document.getElementById('guideNextBtn');
  const guideCloseBtn = document.getElementById('guideCloseBtn');

  function currentLevel() {
    return LEVELS[currentLevelIdx];
  }

  function countPlannedTurns() {
    let count = 0;
    for (const k of Object.keys(plan.commands)) {
      if (plan.commands[k].some(c => c.type === 'TURN')) count += 1;
    }
    return count;
  }

  function getTurnBudget() {
    const lvl = currentLevel();
    return lvl.isTutorial ? lvl.turnBudget : lvl.turnBudgets[difficulty];
  }

  function shouldShowPreview() {
    const lvl = currentLevel();
    return lvl.isTutorial || difficulty === 'easy';
  }

  function setTurnOnTile(x, y, dir) {
    const k = E.keyOf(x, y);
    const list = plan.commands[k] || [];
    const existingIdx = list.findIndex(c => c.type === 'TURN');
    if (existingIdx !== -1) {
      list[existingIdx].dir = dir;
    } else {
      if (countPlannedTurns() >= getTurnBudget()) {
        hoverBarEl.textContent = `⚠ 转向指令已达当前难度上限（${getTurnBudget()} 次），请先右键取消已有转向或切换更低难度！`;
        return false;
      }
      list.unshift({ type: 'TURN', dir });
    }
    plan.commands[k] = list;
    return true;
  }

  function removeTurnOnTile(x, y) {
    const k = E.keyOf(x, y);
    const list = plan.commands[k];
    if (!list) return false;
    const next = list.filter(c => c.type !== 'TURN');
    if (next.length === list.length) return false;
    if (next.length === 0) delete plan.commands[k];
    else plan.commands[k] = next;
    return true;
  }

  function addItemOnTile(x, y, cmd) {
    const k = E.keyOf(x, y);
    if (!plan.commands[k]) plan.commands[k] = [];
    plan.commands[k].push(cmd);
  }

  function closeTileContextMenu() {
    tileContextMenuEl.classList.remove('open');
    tileContextMenuEl.innerHTML = '';
  }

  function getVisibleAvailableItems() {
    const lvl = currentLevel();
    const prog = getProgress(lvl);
    const set = new Set(lvl.initialBag || []);
    for (const b of lvl.bodies) {
      if (b.type === 'planet' && (!lvl.nightMode || prog.discovered.has(E.keyOf(b.x, b.y)))) {
        set.add(b.item);
      }
    }
    return set;
  }

  function openTileContextMenu(x, y, clientX, clientY) {
    if (mode !== 'planning') return;
    selectedTile = { x, y };
    renderCanvas();

    const k = E.keyOf(x, y);
    const cmds = plan.commands[k] || [];
    const available = getVisibleAvailableItems();

    tileContextMenuEl.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'ctx-head';
    head.innerHTML = `<span>路径格 (${x}, ${y})</span>`;
    const closeX = document.createElement('button');
    closeX.textContent = '×';
    closeX.className = 'ghost';
    closeX.style.padding = '0 5px';
    closeX.onclick = closeTileContextMenu;
    head.appendChild(closeX);
    tileContextMenuEl.appendChild(head);

    // Existing commands on this tile
    if (cmds.length > 0) {
      const lbl = document.createElement('div');
      lbl.className = 'ctx-section-label';
      lbl.textContent = '当前格已部署指令（点击移除）：';
      tileContextMenuEl.appendChild(lbl);

      cmds.forEach((cmd, idx) => {
        const rm = document.createElement('button');
        rm.className = 'ctx-item-btn';
        rm.style.borderColor = '#f87171';
        rm.style.color = '#fecaca';
        rm.innerHTML = `<span>× ${formatCommand(cmd)}</span>`;
        rm.onclick = () => {
          plan.commands[k].splice(idx, 1);
          if (plan.commands[k].length === 0) delete plan.commands[k];
          rebuildPlanningSim();
          renderAll();
          openTileContextMenu(x, y, clientX, clientY);
        };
        tileContextMenuEl.appendChild(rm);
      });
    }

    const addLbl = document.createElement('div');
    addLbl.className = 'ctx-section-label';
    addLbl.textContent = '在此路径格部署道具触发（经过即消耗）：';
    tileContextMenuEl.appendChild(addLbl);

    const subDirBox = document.createElement('div');
    subDirBox.style.display = 'none';

    const metas = Object.values(E.ITEM_META).filter(m => !m.autoOnPickup).sort((a, b) => {
      const aHas = available.has(a.id) ? 0 : 1;
      const bHas = available.has(b.id) ? 0 : 1;
      return aHas - bHas;
    });

    metas.forEach(meta => {
      const btn = document.createElement('button');
      btn.className = 'ctx-item-btn';
      btn.title = meta.desc;
      const star = available.has(meta.id) ? '★ ' : '';
      const durBadge = meta.duration ? `<span class="ctx-dur">持续${meta.duration}单位</span>` : '';
      const extraTag = meta.id === 'PARTICLE' ? `<span class="ctx-dur">选4向</span>` : (meta.id === 'BEACON' ? `<span class="ctx-dur">选牵引</span>` : '');
      btn.innerHTML = `<span>${star}${meta.name}</span>${durBadge || extraTag}`;
      btn.onclick = () => {
        if (meta.id === 'PARTICLE') {
          subDirBox.style.display = 'block';
          subDirBox.innerHTML = '<div class="ctx-section-label" style="color:#fb923c;">选择粒子发射方向：</div>';
          const grid = document.createElement('div');
          grid.className = 'ctx-subgrid';
          E.ORTHO_DIRS.forEach(dIdx => {
            const db = document.createElement('button');
            db.textContent = E.DIRS[dIdx].label;
            db.onclick = () => {
              addItemOnTile(x, y, { type: 'USE_ITEM', item: 'PARTICLE', dir: dIdx });
              closeTileContextMenu();
              rebuildPlanningSim();
              renderAll();
            };
            grid.appendChild(db);
          });
          subDirBox.appendChild(grid);
          return;
        }
        if (meta.id === 'BEACON') {
          subDirBox.style.display = 'block';
          subDirBox.innerHTML = '<div class="ctx-section-label" style="color:#c084fc;">选择信标 45° 牵引方向：</div>';
          const grid = document.createElement('div');
          grid.className = 'ctx-subgrid';
          E.DIRS.forEach(d => {
            const db = document.createElement('button');
            db.textContent = d.label.split(' ')[0];
            db.title = d.label;
            db.onclick = () => {
              addItemOnTile(x, y, { type: 'USE_ITEM', item: 'BEACON', pullDx: d.dx, pullDy: d.dy });
              closeTileContextMenu();
              rebuildPlanningSim();
              renderAll();
            };
            grid.appendChild(db);
          });
          subDirBox.appendChild(grid);
          return;
        }
        addItemOnTile(x, y, { type: 'USE_ITEM', item: meta.id });
        closeTileContextMenu();
        rebuildPlanningSim();
        renderAll();
      };
      tileContextMenuEl.appendChild(btn);
    });

    tileContextMenuEl.appendChild(subDirBox);
    tileContextMenuEl.classList.add('open');

    // Clamp to viewport
    const rect = tileContextMenuEl.getBoundingClientRect();
    const left = Math.min(clientX + 6, window.innerWidth - rect.width - 12);
    const top = Math.min(clientY + 6, window.innerHeight - rect.height - 12);
    tileContextMenuEl.style.left = Math.max(8, left) + 'px';
    tileContextMenuEl.style.top = Math.max(8, top) + 'px';
  }

  function openGuideModal(idx) {
    const lvl = currentLevel();
    const cards = lvl.guideCards || [];
    if (cards.length === 0) return;
    guideIndex = Math.max(0, Math.min(cards.length - 1, idx || 0));
    const card = cards[guideIndex];
    guideModalTitleEl.textContent = `${lvl.name} · ${card.title}`;
    guideModalPageEl.textContent = `${guideIndex + 1} / ${cards.length}`;
    guideModalBodyEl.textContent = card.body;
    guidePrevBtn.disabled = guideIndex === 0;
    guideNextBtn.style.display = guideIndex < cards.length - 1 ? 'inline-block' : 'none';
    guideModalEl.classList.add('open');
  }

  function closeGuideModal() {
    guideModalEl.classList.remove('open');
    seenGuideLevels.add(currentLevel().id);
  }

  function buildLevelTabs() {
    levelTabsEl.innerHTML = '';
    LEVELS.forEach((lvl, i) => {
      const prog = getProgress(lvl);
      const btn = document.createElement('button');
      btn.className = 'level-btn' + (i === currentLevelIdx ? ' active' : '') +
        ((prog.clearedArrival || prog.clearedDestruction) ? ' cleared' : '');
      btn.textContent = lvl.id;
      btn.title = lvl.name;
      btn.onclick = () => selectLevel(i);
      levelTabsEl.appendChild(btn);
    });
  }

  function selectLevel(idx) {
    stopTimer();
    closeTileContextMenu();
    currentLevelIdx = idx;
    const lvl = currentLevel();
    mode = 'planning';
    plan = {
      launchDir: lvl.defaultLaunchDir != null ? lvl.defaultLaunchDir : 2,
      commands: {}
    };
    selectedTile = { x: lvl.start.x, y: lvl.start.y };
    statusBannerEl.className = 'status-banner';
    statusBannerEl.textContent = '';
    rebuildPlanningSim();
    renderAll();

    if (!seenGuideLevels.has(lvl.id)) {
      openGuideModal(0);
    }
  }

  function rebuildPlanningSim() {
    const lvl = currentLevel();
    const prog = getProgress(lvl);
    sim = E.createSimulation(lvl, plan, prog.discovered);
  }

  function stopTimer() {
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
    }
  }

  function syncDiscoveredFromSim() {
    if (!sim) return;
    const prog = getProgress(currentLevel());
    for (const k of sim.discovered) prog.discovered.add(k);
  }

  function checkEndState() {
    if (!sim || !sim.finished) return;
    stopTimer();
    mode = 'ended';
    syncDiscoveredFromSim();
    const lvl = currentLevel();
    const prog = getProgress(lvl);

    if (sim.ship.won) {
      if (sim.ship.winType === 'arrival') prog.clearedArrival = true;
      if (sim.ship.winType === 'destruction') prog.clearedDestruction = true;
      const budget = getTurnBudget();
      const left = Math.max(0, budget - sim.ship.turnsUsed);
      const grade = left >= budget ? 'S' : (left >= 1 ? 'A' : 'B');
      statusBannerEl.className = 'status-banner win';
      statusBannerEl.textContent = `通关成功！（${sim.ship.winType === 'destruction' ? '暴力摧毁核心' : '潜行抵达目标'} · 用时 ${sim.tick} 单位 · 转向 ${sim.ship.turnsUsed}/${budget} · 评级 ${grade}）`;
    } else {
      statusBannerEl.className = 'status-banner lose';
      statusBannerEl.textContent = lvl.nightMode
        ? `探索坠毁！已探明的星图情报已永久保留，请调整路线后发起第 ${prog.attempts + 1} 次尝试。`
        : '航行失败！点击「重置回规划」调整航线或道具节点后再试。';
    }
    renderAll();
  }

  function launchSimulation() {
    closeTileContextMenu();
    const budget = getTurnBudget();
    const used = countPlannedTurns();
    if (used > budget) {
      alert(`当前难度最多允许 ${budget} 次转向，你已放置 ${used} 次，请先右键取消部分转向或切换更低难度！`);
      return;
    }
    const lvl = currentLevel();
    const prog = getProgress(lvl);
    prog.attempts += 1;
    sim = E.createSimulation(lvl, plan, prog.discovered);
    mode = 'running';
    statusBannerEl.className = 'status-banner';
    statusBannerEl.textContent = '';
    renderAll();
    stopTimer();
    playTimer = setInterval(() => {
      if (mode !== 'running') return;
      E.stepSimulation(sim);
      syncDiscoveredFromSim();
      if (sim.finished) checkEndState();
      else renderAll();
    }, playSpeedMs);
  }

  function stepOnce() {
    closeTileContextMenu();
    if (mode === 'planning') {
      const budget = getTurnBudget();
      const used = countPlannedTurns();
      if (used > budget) {
        alert(`当前难度最多允许 ${budget} 次转向，你已放置 ${used} 次！`);
        return;
      }
      const lvl = currentLevel();
      const prog = getProgress(lvl);
      prog.attempts += 1;
      sim = E.createSimulation(lvl, plan, prog.discovered);
      mode = 'paused';
    }
    if (mode === 'paused' || mode === 'running') {
      stopTimer();
      mode = 'paused';
      E.stepSimulation(sim);
      syncDiscoveredFromSim();
      if (sim.finished) checkEndState();
      else renderAll();
    }
  }

  function resetToPlanning() {
    stopTimer();
    closeTileContextMenu();
    mode = 'planning';
    statusBannerEl.className = 'status-banner';
    statusBannerEl.textContent = '';
    rebuildPlanningSim();
    renderAll();
  }

  function formatCommand(cmd) {
    if (cmd.type === 'TURN') {
      return `转向 → ${E.DIRS[cmd.dir].label}`;
    }
    const m = E.ITEM_META[cmd.item];
    const durNote = m.duration ? `(${m.duration}t)` : '';
    if (cmd.item === 'PARTICLE') {
      return `${m.name} → ${E.DIRS[cmd.dir != null ? cmd.dir : 2].label}`;
    }
    return `${m.name}${durNote}`;
  }

  function renderUI() {
    const lvl = currentLevel();
    const prog = getProgress(lvl);
    buildLevelTabs();

    levelTitleEl.textContent = `${lvl.name} [${lvl.category}]`;
    levelSummaryEl.textContent = lvl.summary;

    const budget = getTurnBudget();
    const plannedTurns = countPlannedTurns();
    const remainingTurns = Math.max(0, budget - plannedTurns);

    previewBadgeEl.textContent = lvl.isTutorial
      ? '教学关：唯一解法 · 固定预算 · 预览线开启'
      : (difficulty === 'easy' ? '预览线：开启（简单模式）' : '预览线：关闭（标准/硬核）');
    turnBudgetBadgeEl.textContent = `剩余转向：${remainingTurns} / ${budget} 次`;
    turnBudgetBadgeEl.className = 'turn-badge' + (remainingTurns === 0 ? ' empty' : '');
    launchDirBadgeEl.textContent = `初始发射：${E.DIRS[plan.launchDir].label}`;

    difficultyWrapEl.style.display = lvl.isTutorial ? 'none' : 'inline-flex';
    difficultySelectEl.disabled = mode !== 'planning';
    btnLaunch.disabled = mode === 'running' || mode === 'ended';
    btnPause.disabled = mode !== 'running';
    btnStep.disabled = mode === 'ended';

    // Stats
    const ship = sim.ship;
    const inBH = sim.state.bodies.some(b => !b.destroyed && b.type === 'blackhole' && Math.abs(ship.x - b.x) <= (b.radius || 1) && Math.abs(ship.y - b.y) <= (b.radius || 1));
    let curSpeed = 1.0;
    if (inBH) curSpeed *= 0.5;
    if (ship.accelTicks > 0) curSpeed *= 2.0;

    statHpEl.textContent = `${ship.hp} / ${ship.maxHp}`;
    statShieldEl.textContent = `${ship.shield}`;
    statSpeedEl.textContent = `${curSpeed.toFixed(1)}x`;
    statAccelEl.textContent = `${ship.accelTicks} 单位`;
    statSailEl.textContent = `${ship.solarSailTicks} 单位`;
    statTickAttemptEl.textContent = `${sim.tick} / ${prog.attempts}`;

    // Visual Backpack Slots in Sidebar
    bagCapLabelEl.textContent = `${ship.bag.length} / ${ship.bagCapacity} 格`;
    bagSlotsEl.innerHTML = '';
    for (let i = 0; i < ship.bagCapacity; i++) {
      const slot = document.createElement('div');
      if (i < ship.bag.length) {
        const meta = E.ITEM_META[ship.bag[i]];
        slot.className = 'bag-slot filled';
        slot.title = meta.desc;
        slot.innerHTML = `${meta.name}${meta.duration ? `<span class="slot-sub">持续${meta.duration}单位</span>` : '<span class="slot-sub">已携带</span>'}`;
      } else {
        slot.className = 'bag-slot';
        slot.textContent = '空槽位';
      }
      bagSlotsEl.appendChild(slot);
    }

    const availSet = getVisibleAvailableItems();
    if (availSet.size > 0) {
      const names = Array.from(availSet).map(id => {
        const m = E.ITEM_META[id];
        return m.autoOnPickup ? `${m.name}(即拾即用)` : m.name;
      }).join('、');
      bagHintEl.textContent = `星图可拾取道具：${names}（背包道具可右键路径格预设触发）`;
    } else {
      bagHintEl.textContent = '飞越行星可拾取道具，右键路径格即可预设触发。';
    }

    logBoxEl.innerHTML = sim.logs.map(l => `<div>${l}</div>`).join('');
    logBoxEl.scrollTop = logBoxEl.scrollHeight;
  }

  function tileCenter(x, y) {
    return {
      cx: PAD + x * TILE_SIZE + TILE_SIZE / 2,
      cy: PAD + y * TILE_SIZE + TILE_SIZE / 2
    };
  }

  function drawArrow(x1, y1, x2, y2, color, width) {
    const head = 8;
    const ang = Math.atan2(y2 - y1, x2 - x1);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width || 2.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(ang - Math.PI / 6), y2 - head * Math.sin(ang - Math.PI / 6));
    ctx.lineTo(x2 - head * Math.cos(ang + Math.PI / 6), y2 - head * Math.sin(ang + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function snapVectorToDir(dx, dy) {
    const ang = Math.atan2(dy, dx);
    let best = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < 8; i++) {
      let diff = Math.abs(ang - E.DIRS[i].angle);
      if (diff > Math.PI) diff = 2 * Math.PI - diff;
      if (diff < bestDiff) {
        bestDiff = diff;
        best = i;
      }
    }
    return best;
  }

  function renderCanvas() {
    const lvl = currentLevel();
    const state = sim.state;
    const prog = getProgress(lvl);
    const disc = sim.discovered;

    const w = PAD * 2 + state.cols * TILE_SIZE;
    const h = PAD * 2 + state.rows * TILE_SIZE;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#050914';
    ctx.fillRect(0, 0, w, h);

    // Axis labels
    ctx.fillStyle = '#64748b';
    ctx.font = '11px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let x = 0; x < state.cols; x++) {
      ctx.fillText(String(x), PAD + x * TILE_SIZE + TILE_SIZE / 2, 14);
    }
    for (let y = 0; y < state.rows; y++) {
      ctx.fillText(String(y), 14, PAD + y * TILE_SIZE + TILE_SIZE / 2);
    }

    // Base grid & fog
    for (let y = 0; y < state.rows; y++) {
      for (let x = 0; x < state.cols; x++) {
        const px = PAD + x * TILE_SIZE;
        const py = PAD + y * TILE_SIZE;
        const known = !state.nightMode || disc.has(E.keyOf(x, y));
        ctx.fillStyle = known ? '#0b1220' : '#060a12';
        ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
        ctx.strokeStyle = known ? '#1e293b' : '#111827';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
        if (!known) {
          ctx.fillStyle = 'rgba(148,163,184,0.08)';
          ctx.fillText('·', px + TILE_SIZE / 2, py + TILE_SIZE / 2);
        }
      }
    }

    // Comet orbits
    for (const b of state.bodies) {
      if (b.destroyed || b.type !== 'comet' || !b.orbit) continue;
      if (state.nightMode && !disc.has(E.keyOf(b.x, b.y))) continue;
      ctx.save();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.25)';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      b.orbit.forEach((pt, idx) => {
        const { cx, cy } = tileCenter(pt.x, pt.y);
        if (idx === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    // Area effects
    for (const b of state.bodies) {
      if (b.destroyed) continue;
      const identKnown = !state.nightMode || disc.has('ident:' + b._id);

      if (b.type === 'nebula') {
        if (state.nightMode && !disc.has(E.keyOf(b.x, b.y))) continue;
        const px = PAD + b.x * TILE_SIZE;
        const py = PAD + b.y * TILE_SIZE;
        ctx.fillStyle = 'rgba(139, 92, 246, 0.24)';
        ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.fillStyle = '#c4b5fd';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText('星云', px + TILE_SIZE / 2, py + TILE_SIZE / 2);
      }

      if (b.type === 'blackhole') {
        if (state.nightMode && !disc.has(E.keyOf(b.x, b.y))) continue;
        const r = b.radius || 1;
        for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            const gx = b.x + dx;
            const gy = b.y + dy;
            if (gx < 0 || gx >= state.cols || gy < 0 || gy >= state.rows) continue;
            if (dx === 0 && dy === 0) continue;
            const px = PAD + gx * TILE_SIZE;
            const py = PAD + gy * TILE_SIZE;
            ctx.fillStyle = 'rgba(168, 85, 247, 0.16)';
            ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
            ctx.strokeStyle = 'rgba(192, 132, 252, 0.45)';
            ctx.strokeRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          }
        }
      }

      if (b.type === 'whitedwarf' && identKnown) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const gx = b.x + dx;
            const gy = b.y + dy;
            if (gx < 0 || gx >= state.cols || gy < 0 || gy >= state.rows) continue;
            const px = PAD + gx * TILE_SIZE;
            const py = PAD + gy * TILE_SIZE;
            ctx.fillStyle = 'rgba(56, 189, 248, 0.15)';
            ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          }
        }
      }

      if (b.type === 'redgiant' && identKnown) {
        const arms = [[0, -1], [0, 1], [-1, 0], [1, 0]];
        for (const [dx, dy] of arms) {
          const gx = b.x + dx;
          const gy = b.y + dy;
          if (gx < 0 || gx >= state.cols || gy < 0 || gy >= state.rows) continue;
          const px = PAD + gx * TILE_SIZE;
          const py = PAD + gy * TILE_SIZE;
          ctx.fillStyle = 'rgba(249, 115, 22, 0.22)';
          ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 146, 60, 0.7)';
          ctx.setLineDash([4, 3]);
          ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
          ctx.restore();
          ctx.fillStyle = '#fdba74';
          ctx.font = '10px sans-serif';
          ctx.fillText('气壳', px + TILE_SIZE / 2, py + TILE_SIZE / 2);
        }
      }
    }

    // Neutron Star beams (only alive Neutron Stars)
    for (const ray of sim.beams.rays) {
      if (ray.source.destroyed) continue;
      for (const pt of ray.path) {
        if (state.nightMode && !disc.has(E.keyOf(pt.x, pt.y))) continue;
        const { cx, cy } = tileCenter(pt.x, pt.y);
        ctx.save();
        ctx.strokeStyle = 'rgba(244, 63, 94, 0.75)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        if (ray.dir === 0 || ray.dir === 4) {
          ctx.moveTo(cx, cy - TILE_SIZE / 2);
          ctx.lineTo(cx, cy + TILE_SIZE / 2);
        } else {
          ctx.moveTo(cx - TILE_SIZE / 2, cy);
          ctx.lineTo(cx + TILE_SIZE / 2, cy);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // Start tile
    {
      const { cx, cy } = tileCenter(state.start.x, state.start.y);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cx - 21, cy - 21, 42, 42);
      ctx.fillStyle = '#7dd3fc';
      ctx.font = '10px sans-serif';
      ctx.fillText('起点', cx, cy + 16);
    }

    // Target tile (arrival OR destruction always valid)
    if (!state.target.destroyed) {
      const { cx, cy } = tileCenter(state.target.x, state.target.y);
      ctx.save();
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 18);
      ctx.lineTo(cx + 18, cy);
      ctx.lineTo(cx, cy + 18);
      ctx.lineTo(cx - 18, cy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#04120c';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('目标', cx, cy + 1);
      ctx.restore();
    }

    // Bodies
    for (const b of state.bodies) {
      if (b.destroyed || b.type === 'nebula') continue;
      if (state.nightMode && !disc.has(E.keyOf(b.x, b.y))) continue;
      const { cx, cy } = tileCenter(b.x, b.y);
      const identKnown = !state.nightMode || disc.has('ident:' + b._id);

      if ((b.type === 'star' || b.type === 'whitedwarf' || b.type === 'redgiant') && !identKnown) {
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(cx, cy, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText('恒?', cx, cy + 1);
        continue;
      }

      if (b.type === 'star') {
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(cx, cy, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#451a03';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText('恒星', cx, cy + 1);
      } else if (b.type === 'redgiant') {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(cx, cy, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 12px sans-serif';
        ctx.fillText('红巨', cx, cy + 1);
      } else if (b.type === 'whitedwarf') {
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(cx, cy, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#0c4a6e';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('白矮', cx, cy + 1);
      } else if (b.type === 'blackhole') {
        ctx.fillStyle = '#020617';
        ctx.beginPath();
        ctx.arc(cx, cy, 17, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = '#e9d5ff';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('黑洞', cx, cy + 1);
      } else if (b.type === 'neutron') {
        const info = E.getNeutronCycleInfo(b, sim.tick);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(cx, cy, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#082f49';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(info.phase === 0 ? '中↕' : '中↔', cx, cy - 1);

        ctx.fillStyle = '#0f172a';
        ctx.fillRect(cx - 19, cy + 11, 38, 13);
        ctx.strokeStyle = '#f43f5e';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx - 19, cy + 11, 38, 13);
        ctx.fillStyle = '#fda4af';
        ctx.font = 'bold 9.5px monospace';
        ctx.fillText(`T${info.period}:${info.stepInPeriod}/${info.period}`, cx, cy + 18);
      } else if (b.type === 'planet') {
        ctx.fillStyle = b.looted ? '#334155' : '#14b8a6';
        ctx.beginPath();
        ctx.arc(cx, cy, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b.looted ? '#94a3b8' : '#042f2e';
        ctx.font = 'bold 11px sans-serif';
        const short = E.ITEM_META[b.item] ? E.ITEM_META[b.item].short : '?';
        ctx.fillText(b.looted ? '空' : short, cx, cy + 1);
      } else if (b.type === 'asteroid') {
        ctx.fillStyle = '#78716c';
        ctx.fillRect(cx - 16, cy - 14, 32, 28);
        ctx.strokeStyle = '#d6d3d1';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cx - 16, cy - 14, 32, 28);
        ctx.fillStyle = '#fafaf9';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('陨石', cx, cy + 1);
      } else if (b.type === 'wormhole') {
        ctx.strokeStyle = '#e879f9';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#f5d0fe';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('虫' + b.pairId, cx, cy + 1);
      } else if (b.type === 'comet') {
        if (b.tail) {
          b.tail.forEach((t, ti) => {
            const tc = tileCenter(t.x, t.y);
            ctx.fillStyle = ti === 0 ? 'rgba(250, 204, 21, 0.35)' : 'rgba(250, 204, 21, 0.18)';
            ctx.fillRect(tc.cx - 18, tc.cy - 18, 36, 36);
            ctx.fillStyle = '#fde047';
            ctx.font = '10px sans-serif';
            ctx.fillText('彗尾', tc.cx, tc.cy);
          });
        }
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(cx, cy, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#422006';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText('彗核', cx, cy + 1);
      }
    }

    // Active Gravity Beacons
    for (const bc of sim.beacons) {
      if (!bc.active) continue;
      const { cx, cy } = tileCenter(bc.x, bc.y);
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 19, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#d8b4fe';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('信标', cx, cy - 13);
    }

    // Trajectory Preview in Tutorial levels OR Easy mode
    if (mode === 'planning' && shouldShowPreview()) {
      const prev = E.simulatePreview(lvl, plan, prog.discovered);
      if (prev.shipTrail.length > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        prev.shipTrail.forEach((pt, idx) => {
          const { cx, cy } = tileCenter(pt.x, pt.y);
          if (idx === 0) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        });
        ctx.stroke();
        ctx.restore();
      }
      for (const ptrail of prev.particleTrails) {
        if (ptrail.length > 1) {
          ctx.save();
          ctx.strokeStyle = 'rgba(251, 146, 60, 0.85)';
          ctx.setLineDash([3, 4]);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ptrail.forEach((pt, idx) => {
            const { cx, cy } = tileCenter(pt.x, pt.y);
            if (idx === 0) ctx.moveTo(cx, cy);
            else ctx.lineTo(cx, cy);
          });
          ctx.stroke();
          ctx.restore();
        }
      }
    } else if (mode !== 'planning') {
      if (sim.ship.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        sim.ship.trail.forEach((pt, idx) => {
          const { cx, cy } = tileCenter(pt.x, pt.y);
          if (idx === 0) ctx.moveTo(cx, cy);
          else ctx.lineTo(cx, cy);
        });
        ctx.stroke();
        ctx.restore();
      }
    }

    // Post-explosion lingering radiation zones
    if (sim.radiationTiles && sim.radiationTiles.size > 0) {
      for (const rk of sim.radiationTiles) {
        const [rx, ry] = rk.split(',').map(Number);
        const px = PAD + rx * TILE_SIZE;
        const py = PAD + ry * TILE_SIZE;
        ctx.fillStyle = 'rgba(234, 179, 8, 0.18)';
        ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
        ctx.restore();
        ctx.fillStyle = 'rgba(253, 224, 71, 0.8)';
        ctx.font = 'bold 9.5px sans-serif';
        ctx.fillText('☢辐射', px + TILE_SIZE / 2, py + TILE_SIZE - 10);
      }
    }

    // Explosions
    for (const ex of sim.explosions) {
      for (let y = 0; y < state.rows; y++) {
        for (let x = 0; x < state.cols; x++) {
          const hit = ex.radiusMode === 'diamond13'
            ? (Math.abs(x - ex.x) + Math.abs(y - ex.y) <= 2)
            : (Math.abs(x - ex.x) <= 1 && Math.abs(y - ex.y) <= 1);
          if (hit) {
            const px = PAD + x * TILE_SIZE;
            const py = PAD + y * TILE_SIZE;
            ctx.fillStyle = ex.sourceType === 'whitedwarf'
              ? 'rgba(56, 189, 248, 0.35)'
              : 'rgba(249, 115, 22, 0.42)';
            ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          }
        }
      }
    }

    // Planned Commands Badges
    for (const k of Object.keys(plan.commands)) {
      const list = plan.commands[k];
      if (!list || list.length === 0) continue;
      const [x, y] = k.split(',').map(Number);
      const px = PAD + x * TILE_SIZE;
      const py = PAD + y * TILE_SIZE;

      const turnCmd = list.find(c => c.type === 'TURN');
      const itemCmds = list.filter(c => c.type === 'USE_ITEM');

      if (turnCmd) {
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(px + TILE_SIZE - 20, py + 2, 18, 17);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 11px sans-serif';
        ctx.fillText(E.DIRS[turnCmd.dir].label.split(' ')[0], px + TILE_SIZE - 11, py + 11);
      }

      if (itemCmds.length > 0) {
        const first = itemCmds[0];
        const meta = E.ITEM_META[first.item];
        const label = meta.duration ? `${meta.short}${meta.duration}t` : meta.short;
        ctx.fillStyle = '#b45309';
        ctx.fillRect(px + 2, py + 2, meta.duration ? 24 : 18, 17);
        ctx.fillStyle = '#fef3c7';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(label, px + (meta.duration ? 14 : 11), py + 11);
      }
    }

    // Live Particles
    for (const p of sim.particles) {
      const { cx, cy } = tileCenter(p.x, p.y);
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(cx, cy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Ship
    if (sim.ship.alive) {
      const { cx, cy } = tileCenter(sim.ship.x, sim.ship.y);
      const ang = E.DIRS[sim.ship.heading].angle;

      if (state.nightMode) {
        const inNeb = state.bodies.some(b => !b.destroyed && b.type === 'nebula' && b.x === sim.ship.x && b.y === sim.ship.y);
        ctx.save();
        ctx.strokeStyle = inNeb ? 'rgba(167, 139, 250, 0.5)' : 'rgba(56, 189, 248, 0.35)';
        ctx.setLineDash([3, 3]);
        for (let y = 0; y < state.rows; y++) {
          for (let x = 0; x < state.cols; x++) {
            const inRadar = inNeb
              ? Math.max(Math.abs(x - sim.ship.x), Math.abs(y - sim.ship.y)) <= 1
              : (Math.abs(x - sim.ship.x) + Math.abs(y - sim.ship.y)) <= 2;
            if (inRadar) {
              ctx.strokeRect(PAD + x * TILE_SIZE + 1, PAD + y * TILE_SIZE + 1, TILE_SIZE - 2, TILE_SIZE - 2);
            }
          }
        }
        ctx.restore();
      }

      if (sim.ship.shield > 0) {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 20, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(-11, -10);
      ctx.lineTo(-6, 0);
      ctx.lineTo(-11, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Selected tile highlight
    if (selectedTile) {
      const px = PAD + selectedTile.x * TILE_SIZE;
      const py = PAD + selectedTile.y * TILE_SIZE;
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    }

    // Drag-to-steer overlay arrow
    if (dragState && dragState.moved && dragState.dirIdx != null) {
      const { cx, cy } = tileCenter(dragState.startTile.x, dragState.startTile.y);
      const d = E.DIRS[dragState.dirIdx];
      const tx = cx + d.dx * 36;
      const ty = cy + d.dy * 36;
      const isStart = dragState.startTile.x === state.start.x && dragState.startTile.y === state.start.y;
      const color = isStart ? '#38bdf8' : '#facc15';
      drawArrow(cx, cy, tx, ty, color, 3.5);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(tx - 34, ty - 26, 68, 18);
      ctx.fillStyle = color;
      ctx.font = 'bold 11px sans-serif';
      ctx.fillText((isStart ? '发射 ' : '转向 ') + d.label, tx, ty - 17);
    }
  }

  function describeTile(x, y) {
    const state = sim.state;
    const disc = sim.discovered;
    if (state.nightMode && !disc.has(E.keyOf(x, y))) {
      return `(${x}, ${y}) 未探测星域（黑夜迷雾覆盖）`;
    }
    const notes = [`(${x}, ${y})`];
    if (x === state.start.x && y === state.start.y) notes.push('起点（左键拖动设定发射方向）');
    if (x === state.target.x && y === state.target.y && !state.target.destroyed) {
      notes.push('目标核心（抵达或爆炸摧毁均可通关）');
    }
    for (const b of state.bodies) {
      if (b.destroyed) continue;
      const identKnown = !state.nightMode || disc.has('ident:' + b._id);
      if (b.x === x && b.y === y) {
        if ((b.type === 'star' || b.type === 'whitedwarf' || b.type === 'redgiant') && !identKnown) {
          notes.push('未知恒星（靠近雷达扫描识别类型）');
        } else if (b.type === 'star') notes.push('正常恒星（实心障碍；3×3内用戴森球可回1血+4单位2.0x加速）');
        else if (b.type === 'redgiant') notes.push('红巨星核心（粒子命中引发13格超新星）');
        else if (b.type === 'whitedwarf') notes.push('白矮星核心（粒子命中触发Ia型充能；周围3×3有高温辐射）');
        else if (b.type === 'blackhole') notes.push('黑洞中心（进入即死，免疫超新星）');
        else if (b.type === 'neutron') {
          const info = E.getNeutronCycleInfo(b, sim.tick);
          notes.push(`中子星（切换周期：每 ${info.period} 单位切换横/竖射线，当前第 ${info.stepInPeriod}/${info.period} 单位；被炸毁会引发连锁爆炸）`);
        }
        else if (b.type === 'planet') notes.push(b.looted ? '行星（道具已拾取）' : `行星道具点：【${E.ITEM_META[b.item].name}】— ${E.ITEM_META[b.item].desc}`);
        else if (b.type === 'nebula') notes.push('星云（阻挡中子星射线；进入时雷达缩为3×3）');
        else if (b.type === 'asteroid') notes.push('小行星带（阻挡粒子与普通飞船；2.0x加速状态可撞碎）');
        else if (b.type === 'wormhole') notes.push(`虫洞 ${b.pairId}（保向保速瞬移至另一端）`);
        else if (b.type === 'comet') notes.push('周期彗星彗核（撞击-1HP；彗尾遮蔽射线与辐射）');
      } else if (b.type === 'redgiant' && identKnown && Math.abs(x - b.x) + Math.abs(y - b.y) <= 1) {
        notes.push('红巨星外层气壳（阻挡飞船，但引爆粒子可穿透）');
      } else if (b.type === 'blackhole' && Math.abs(x - b.x) <= (b.radius || 1) && Math.abs(y - b.y) <= (b.radius || 1)) {
        notes.push('黑洞引力圈（0.5x减速并强制向中心偏转45°）');
      } else if (b.type === 'whitedwarf' && identKnown && Math.abs(x - b.x) <= 1 && Math.abs(y - b.y) <= 1) {
        notes.push('白矮星高温辐射区（进入扣1层护盾/HP，太阳帆可吸收加速）');
      }
    }
    if (sim.radiationTiles && sim.radiationTiles.has(E.keyOf(x, y))) {
      notes.push('爆炸残余辐射区（飞船进入或停留每单位扣 1 血）');
    }
    const cmds = plan.commands[E.keyOf(x, y)];
    if (cmds && cmds.length > 0) {
      notes.push('已设指令：' + cmds.map(formatCommand).join('、'));
    }
    return notes.join(' | ');
  }

  function renderAll() {
    renderUI();
    renderCanvas();
  }

  function canvasCoordsFromEvent(ev) {
    const rect = canvas.getBoundingClientRect();
    const mx = ev.clientX - rect.left;
    const my = ev.clientY - rect.top;
    const x = Math.floor((mx - PAD) / TILE_SIZE);
    const y = Math.floor((my - PAD) / TILE_SIZE);
    return { mx, my, x, y };
  }

  canvas.addEventListener('mousedown', ev => {
    if (ev.button === 2) return;
    closeTileContextMenu();
    const { mx, my, x, y } = canvasCoordsFromEvent(ev);
    const lvl = currentLevel();
    if (x < 0 || x >= lvl.cols || y < 0 || y >= lvl.rows) return;
    selectedTile = { x, y };
    if (mode === 'planning') {
      dragState = {
        startTile: { x, y },
        startPx: { x: mx, y: my },
        curPx: { x: mx, y: my },
        dirIdx: null,
        moved: false
      };
    }
    renderAll();
  });

  window.addEventListener('mousemove', ev => {
    const { mx, my, x, y } = canvasCoordsFromEvent(ev);
    const lvl = currentLevel();

    if (dragState && mode === 'planning') {
      const dx = mx - dragState.startPx.x;
      const dy = my - dragState.startPx.y;
      if (Math.hypot(dx, dy) >= 14) {
        dragState.moved = true;
        dragState.curPx = { x: mx, y: my };
        dragState.dirIdx = snapVectorToDir(dx, dy);
      } else {
        dragState.moved = false;
        dragState.dirIdx = null;
      }
      renderCanvas();
    }

    if (x >= 0 && x < lvl.cols && y >= 0 && y < lvl.rows) {
      hoverBarEl.textContent = describeTile(x, y);
    }
  });

  window.addEventListener('mouseup', () => {
    if (!dragState) return;
    const ds = dragState;
    dragState = null;
    if (mode !== 'planning') return;

    if (ds.moved && ds.dirIdx != null) {
      const lvl = currentLevel();
      if (ds.startTile.x === lvl.start.x && ds.startTile.y === lvl.start.y) {
        plan.launchDir = ds.dirIdx;
      } else {
        setTurnOnTile(ds.startTile.x, ds.startTile.y, ds.dirIdx);
      }
      rebuildPlanningSim();
      renderAll();
    }
  });

  canvas.addEventListener('contextmenu', ev => {
    ev.preventDefault();
    if (mode !== 'planning') return;
    const { x, y } = canvasCoordsFromEvent(ev);
    const lvl = currentLevel();
    if (x < 0 || x >= lvl.cols || y < 0 || y >= lvl.rows) return;
    openTileContextMenu(x, y, ev.clientX, ev.clientY);
  });

  document.addEventListener('mousedown', ev => {
    if (tileContextMenuEl.classList.contains('open') && !tileContextMenuEl.contains(ev.target) && ev.target !== canvas) {
      closeTileContextMenu();
    }
  });

  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') {
      closeTileContextMenu();
      closeGuideModal();
    }
  });

  difficultySelectEl.addEventListener('change', () => {
    difficulty = difficultySelectEl.value;
    closeTileContextMenu();
    rebuildPlanningSim();
    renderAll();
  });

  btnLaunch.addEventListener('click', launchSimulation);
  btnPause.addEventListener('click', () => {
    if (mode === 'running') {
      stopTimer();
      mode = 'paused';
      renderAll();
    }
  });
  btnStep.addEventListener('click', stepOnce);
  btnReset.addEventListener('click', resetToPlanning);

  btnResetFog.addEventListener('click', () => {
    const lvl = currentLevel();
    levelProgress[lvl.id] = {
      discovered: E.getInitialDiscovered(lvl),
      attempts: 0,
      clearedArrival: false,
      clearedDestruction: false
    };
    resetToPlanning();
  });

  speedToggleBtn.addEventListener('click', () => {
    playSpeedMs = playSpeedMs === 450 ? 180 : 450;
    speedToggleBtn.textContent = playSpeedMs === 180 ? '演播速度: 2x' : '演播速度: 1x';
    if (mode === 'running') {
      stopTimer();
      playTimer = setInterval(() => {
        if (mode !== 'running') return;
        E.stepSimulation(sim);
        syncDiscoveredFromSim();
        if (sim.finished) checkEndState();
        else renderAll();
      }, playSpeedMs);
    }
  });

  // Modal events
  btnOpenGuide.addEventListener('click', () => openGuideModal(0));
  guidePrevBtn.addEventListener('click', () => openGuideModal(guideIndex - 1));
  guideNextBtn.addEventListener('click', () => openGuideModal(guideIndex + 1));
  guideCloseBtn.addEventListener('click', closeGuideModal);
  guideModalEl.addEventListener('click', ev => {
    if (ev.target === guideModalEl) closeGuideModal();
  });

  // Init
  selectLevel(0);
})();
