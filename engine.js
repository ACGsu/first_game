(function (global) {
  'use strict';

  const DIRS = [
    { name: 'N',  label: '↑ 上',   dx: 0,  dy: -1, angle: -Math.PI / 2 },
    { name: 'NE', label: '↗ 右上', dx: 1,  dy: -1, angle: -Math.PI / 4 },
    { name: 'E',  label: '→ 右',   dx: 1,  dy: 0,  angle: 0 },
    { name: 'SE', label: '↘ 右下', dx: 1,  dy: 1,  angle: Math.PI / 4 },
    { name: 'S',  label: '↓ 下',   dx: 0,  dy: 1,  angle: Math.PI / 2 },
    { name: 'SW', label: '↙ 左下', dx: -1, dy: 1,  angle: (3 * Math.PI) / 4 },
    { name: 'W',  label: '← 左',   dx: -1, dy: 0,  angle: Math.PI },
    { name: 'NW', label: '↖ 左上', dx: -1, dy: -1, angle: (-3 * Math.PI) / 4 }
  ];

  const ORTHO_DIRS = [0, 2, 4, 6]; // N, E, S, W

  const ITEM_META = {
    SHIELD:      { id: 'SHIELD',      name: '护盾',       short: '盾', duration: null, autoOnPickup: true,  desc: '即拾即用：飞越行星拾取后自动开启 1 层护盾（不占背包），抵消下 1 次伤害后消失' },
    ACCELERATOR: { id: 'ACCELERATOR', name: '加速器',     short: '速', duration: 4,    autoOnPickup: true,  desc: '即拾即用：经过行星拾取后立即触发！持续 4 单位获得 2.0x 速度，可无伤撞碎小行星带' },
    DYSON:       { id: 'DYSON',       name: '戴森球',     short: '戴', duration: 4,    autoOnPickup: false, desc: '路径触发（需在正常恒星 3×3 内）：恢复 1 HP 并获持续 4 单位的 2.0x 加速' },
    PARTICLE:    { id: 'PARTICLE',    name: '引爆粒子',   short: '粒', duration: null, autoOnPickup: false, desc: '路径触发：向正交4向发射；受黑洞偏转45°、白矮星充能/折射，击中红巨星中心引爆13格超新星' },
    SOLAR_SAIL:  { id: 'SOLAR_SAIL',  name: '太阳帆',     short: '帆', duration: 5,    autoOnPickup: false, desc: '路径触发：持续 5 单位免疫射线与辐射，每次吸收转为 3 单位 2.0x 加速' },
    WARP:        { id: 'WARP',        name: '空间跃迁器', short: '跃', duration: null, autoOnPickup: false, desc: '路径触发：沿当前航向瞬间越过 2 格（跳过中间1格障碍/黑洞中心）' },
    BEACON:      { id: 'BEACON',      name: '引力信标',   short: '标', duration: null, autoOnPickup: false, desc: '路径触发：在当前格部署临时引力源，使下次经过的粒子或飞船偏转 45°' }
  };

  function keyOf(x, y) {
    return x + ',' + y;
  }

  function cloneLevelState(levelDef) {
    const bodies = levelDef.bodies.map((b, idx) => Object.assign({
      _id: 'b' + idx,
      destroyed: false,
      looted: false,
      orbitIndex: b.orbitIndex || 0,
      tail: b.tail ? b.tail.map(t => ({ x: t.x, y: t.y })) : []
    }, b));
    return {
      cols: levelDef.cols,
      rows: levelDef.rows,
      start: { x: levelDef.start.x, y: levelDef.start.y },
      target: Object.assign({ destroyed: false }, levelDef.target),
      nightMode: !!levelDef.nightMode,
      bodies
    };
  }

  function turnToward(currentDir, fromX, fromY, targetX, targetY) {
    const vx = targetX - fromX;
    const vy = targetY - fromY;
    if (vx === 0 && vy === 0) return currentDir;
    const targetAngle = Math.atan2(vy, vx);
    const curAngle = DIRS[currentDir].angle;
    let diff = targetAngle - curAngle;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff <= -Math.PI) diff += 2 * Math.PI;
    if (Math.abs(diff) < 1e-6) return currentDir;
    // 180 deg tie -> clockwise (+1)
    if (Math.abs(Math.abs(diff) - Math.PI) < 1e-6) {
      return (currentDir + 1) % 8;
    }
    return diff > 0 ? (currentDir + 1) % 8 : (currentDir + 7) % 8;
  }

  function inBounds(state, x, y) {
    return x >= 0 && x < state.cols && y >= 0 && y < state.rows;
  }

  function isNebulaAt(state, x, y) {
    return state.bodies.some(b => !b.destroyed && b.type === 'nebula' && b.x === x && b.y === y);
  }

  function getBlackHoleAt(state, x, y) {
    for (const b of state.bodies) {
      if (b.destroyed || b.type !== 'blackhole') continue;
      const r = b.radius || 1;
      if (Math.abs(x - b.x) <= r && Math.abs(y - b.y) <= r) {
        return b;
      }
    }
    return null;
  }

  function getRedGiantCenterAt(state, x, y) {
    return state.bodies.find(b => !b.destroyed && b.type === 'redgiant' && b.x === x && b.y === y) || null;
  }

  function getRedGiantBodyAt(state, x, y) {
    return state.bodies.find(b => !b.destroyed && b.type === 'redgiant' && (Math.abs(x - b.x) + Math.abs(y - b.y) <= 1)) || null;
  }

  function isCometShieldingAt(state, x, y) {
    for (const b of state.bodies) {
      if (b.destroyed || b.type !== 'comet') continue;
      if (b.x === x && b.y === y) return true;
      if (b.tail && b.tail.some(t => t.x === x && t.y === y)) return true;
    }
    return false;
  }

  function blocksBeamAt(state, x, y) {
    if (isNebulaAt(state, x, y)) return true;
    if (isCometShieldingAt(state, x, y)) return true;
    for (const b of state.bodies) {
      if (b.destroyed) continue;
      if (b.type === 'star' || b.type === 'whitedwarf' || b.type === 'neutron' || b.type === 'blackhole' || b.type === 'asteroid') {
        if (b.x === x && b.y === y) return true;
      }
      // Red Giant: ONLY 1-tile center blocks beams (outer 4 envelope arms do NOT block!)
      if (b.type === 'redgiant' && b.x === x && b.y === y) return true;
    }
    return false;
  }

  function getNeutronPhase(b, tick) {
    const period = b.period || 2;
    const offset = b.phaseOffset || 0;
    // tick >= 1 during simulation; tick 0 = initial preview state
    const t = Math.max(0, tick - 1);
    return (Math.floor(t / period) + offset) % 2; // 0: N/S, 1: E/W
  }

  function getNeutronCycleInfo(b, tick) {
    const period = b.period || 2;
    const phase = getNeutronPhase(b, tick);
    const t = Math.max(0, tick - 1);
    const stepInPeriod = (t % period) + 1;
    const ticksRemaining = period - (t % period);
    return { period, phase, stepInPeriod, ticksRemaining };
  }

  function computeNeutronBeams(state, tick) {
    const beamTiles = new Set();
    const rays = [];
    for (const b of state.bodies) {
      if (b.destroyed || b.type !== 'neutron') continue;
      const phase = getNeutronPhase(b, tick);
      const dirs = phase === 0 ? [0, 4] : [2, 6];
      for (const d of dirs) {
        const { dx, dy } = DIRS[d];
        const path = [];
        let cx = b.x + dx;
        let cy = b.y + dy;
        while (inBounds(state, cx, cy)) {
          if (blocksBeamAt(state, cx, cy)) {
            break;
          }
          beamTiles.add(keyOf(cx, cy));
          path.push({ x: cx, y: cy });
          cx += dx;
          cy += dy;
        }
        rays.push({ source: b, dir: d, path });
      }
    }
    return { beamTiles, rays };
  }

  function getInitialDiscovered(levelDef) {
    const set = new Set();
    set.add(keyOf(levelDef.start.x, levelDef.start.y));
    set.add(keyOf(levelDef.target.x, levelDef.target.y));
    if (!levelDef.nightMode) {
      for (let y = 0; y < levelDef.rows; y++) {
        for (let x = 0; x < levelDef.cols; x++) {
          set.add(keyOf(x, y));
        }
      }
      return set;
    }
    // Night Mode: only Star centers (unknown type) and Neutron Stars are initially marked
    for (const b of levelDef.bodies) {
      if (b.type === 'star' || b.type === 'whitedwarf' || b.type === 'redgiant' || b.type === 'neutron') {
        set.add(keyOf(b.x, b.y));
      }
    }
    return set;
  }

  function scanRadar(state, ship, discoveredSet, newlyRevealed) {
    if (!state.nightMode) return;
    const inNeb = isNebulaAt(state, ship.x, ship.y);
    for (let y = 0; y < state.rows; y++) {
      for (let x = 0; x < state.cols; x++) {
        const dist = inNeb
          ? Math.max(Math.abs(x - ship.x), Math.abs(y - ship.y)) <= 1
          : (Math.abs(x - ship.x) + Math.abs(y - ship.y)) <= 2;
        if (dist) {
          const k = keyOf(x, y);
          if (!discoveredSet.has(k)) {
            discoveredSet.add(k);
          }
          // Reveal true identity of any star center in range
          for (const b of state.bodies) {
            if (b.x === x && b.y === y && (b.type === 'redgiant' || b.type === 'whitedwarf' || b.type === 'star')) {
              const idKey = 'ident:' + b._id;
              if (!discoveredSet.has(idKey)) {
                discoveredSet.add(idKey);
                if (newlyRevealed) newlyRevealed.push(b);
              }
            }
          }
        }
      }
    }
  }

  function createSimulation(levelDef, plan, existingDiscovered) {
    const state = cloneLevelState(levelDef);
    const ship = {
      x: state.start.x,
      y: state.start.y,
      heading: plan.launchDir != null ? plan.launchDir : (levelDef.defaultLaunchDir != null ? levelDef.defaultLaunchDir : 2),
      hp: levelDef.initialHp != null ? levelDef.initialHp : 3,
      maxHp: levelDef.maxHp != null ? levelDef.maxHp : 3,
      shield: levelDef.initialShield || 0,
      bagCapacity: levelDef.bagCapacity != null ? levelDef.bagCapacity : 3,
      bag: (levelDef.initialBag || []).slice(),
      accelTicks: 0,
      solarSailTicks: 0,
      moveAccum: 0,
      alive: true,
      won: false,
      winType: null,
      trail: [{ x: state.start.x, y: state.start.y }],
      destroyedCount: 0,
      turnsUsed: 0
    };

    const commands = {};
    if (plan.commands) {
      for (const k of Object.keys(plan.commands)) {
        commands[k] = plan.commands[k].map(c => Object.assign({ used: false }, c));
      }
    }

    const discovered = existingDiscovered ? new Set(existingDiscovered) : getInitialDiscovered(levelDef);
    scanRadar(state, ship, discovered);

    const sim = {
      levelDef,
      state,
      ship,
      commands,
      particles: [],
      particleTrails: [],
      beacons: [],
      explosions: [],
      radiationTiles: new Set(),
      enteredRadiationThisTick: false,
      beams: computeNeutronBeams(state, 0),
      tick: 0,
      finished: false,
      discovered,
      logs: [`起航准备就绪：坐标 (${ship.x}, ${ship.y})，朝向 ${DIRS[ship.heading].label}`]
    };
    return sim;
  }

  function applyDamage(sim, amount, sourceLabel) {
    const { ship, logs } = sim;
    if (!ship.alive || sim.finished) return;
    if (ship.shield > 0) {
      ship.shield -= 1;
      logs.push(`[T${sim.tick}] 护盾抵消了来自【${sourceLabel}】的伤害（剩余护盾 ${ship.shield}）`);
      return;
    }
    ship.hp -= amount;
    logs.push(`[T${sim.tick}] 受到【${sourceLabel}】伤害 -${amount} HP（剩余 ${Math.max(0, ship.hp)}/${ship.maxHp}）`);
    if (ship.hp <= 0) {
      ship.hp = 0;
      ship.alive = false;
      sim.finished = true;
      logs.push(`[T${sim.tick}] 飞船装甲击穿，航行失败！`);
    }
  }

  function triggerExplosion(sim, cx, cy, radiusMode, sourceType) {
    const { state, ship, logs } = sim;
    const isDiamond13 = radiusMode === 'diamond13';
    const is3x3 = radiusMode === 'square3x3';

    sim.explosions.push({ x: cx, y: cy, radiusMode, sourceType, tick: sim.tick });

    if (sourceType === 'whitedwarf') {
      // Type Ia Supernova: harmless to player, grants +1 shield and +1 particle
      ship.shield += 1;
      if (ship.bag.length < ship.bagCapacity) {
        ship.bag.push('PARTICLE');
        logs.push(`[T${sim.tick}] 白矮星 (${cx},${cy}) 触发 Ia 型超新星！护盾 +1 且获得 1 枚引爆粒子`);
      } else {
        logs.push(`[T${sim.tick}] 白矮星 (${cx},${cy}) 触发 Ia 型超新星！护盾 +1（背包已满）`);
      }
      const wd = state.bodies.find(b => !b.destroyed && b.type === 'whitedwarf' && b.x === cx && b.y === cy);
      if (wd) wd.destroyed = true;
      return;
    }

    const inRange = (x, y) => {
      if (isDiamond13) return Math.abs(x - cx) + Math.abs(y - cy) <= 2;
      if (is3x3) return Math.abs(x - cx) <= 1 && Math.abs(y - cy) <= 1;
      return false;
    };

    // Leave persistent radiation zone across explosion range
    for (let y = 0; y < state.rows; y++) {
      for (let x = 0; x < state.cols; x++) {
        if (inRange(x, y)) {
          sim.radiationTiles.add(keyOf(x, y));
        }
      }
    }

    const chainNeutrons = [];
    for (const b of state.bodies) {
      if (b.destroyed || b.type === 'blackhole' || b.type === 'nebula' || b.type === 'wormhole') continue;
      if (inRange(b.x, b.y)) {
        b.destroyed = true;
        ship.destroyedCount += 1;
        if (b.type === 'neutron' && !(b.x === cx && b.y === cy)) {
          chainNeutrons.push(b);
        }
      }
    }

    if (!state.target.destroyed && inRange(state.target.x, state.target.y)) {
      state.target.destroyed = true;
      logs.push(`[T${sim.tick}] 爆炸波及并摧毁了目标核心 (${state.target.x}, ${state.target.y})！`);
    }

    if (ship.alive && inRange(ship.x, ship.y)) {
      ship.hp = 0;
      ship.alive = false;
      sim.finished = true;
      logs.push(`[T${sim.tick}] 飞船在${sourceType === 'neutron' ? '中子星连锁爆炸' : '超新星爆炸'}瞬间处于波及范围内，立即毁灭！`);
    }

    for (const ns of chainNeutrons) {
      logs.push(`[T${sim.tick}] 中子星 (${ns.x}, ${ns.y}) 被卷入爆炸，触发二次连锁爆轰！`);
      triggerExplosion(sim, ns.x, ns.y, 'diamond13', 'neutron');
    }

    // Immediately refresh Neutron Star beams so destroyed Neutron Stars stop emitting at once
    sim.beams = computeNeutronBeams(state, sim.tick);
  }

  function executeCommandsAt(sim, x, y) {
    const { ship, state, commands, logs } = sim;
    const list = commands[keyOf(x, y)];
    if (!list) return;

    let turnUsedHere = false;
    for (const cmd of list) {
      if (cmd.used || !ship.alive || sim.finished) continue;
      if (cmd.type === 'TURN') {
        if (turnUsedHere) {
          cmd.used = true;
          continue;
        }
        turnUsedHere = true;
        cmd.used = true;
        ship.heading = cmd.dir;
        ship.turnsUsed += 1;
        logs.push(`[T${sim.tick}] 在 (${x},${y}) 执行转向 → ${DIRS[cmd.dir].label}`);
      } else if (cmd.type === 'USE_ITEM') {
        const idx = ship.bag.indexOf(cmd.item);
        if (idx === -1) {
          logs.push(`[T${sim.tick}] 节点 (${x},${y}) 无法使用【${ITEM_META[cmd.item].name}】：背包中无此道具`);
          cmd.used = true;
          continue;
        }
        if (cmd.item === 'DYSON') {
          const nearNormalStar = state.bodies.find(
            b => !b.destroyed && b.type === 'star' && Math.abs(b.x - x) <= 1 && Math.abs(b.y - y) <= 1
          );
          if (!nearNormalStar) {
            logs.push(`[T${sim.tick}] 戴森球部署失败：(${x},${y}) 周围3×3内没有正常恒星`);
            cmd.used = true;
            continue;
          }
          ship.bag.splice(idx, 1);
          cmd.used = true;
          ship.hp = Math.min(ship.maxHp, ship.hp + 1);
          ship.accelTicks = Math.max(ship.accelTicks, 4);
          logs.push(`[T${sim.tick}] 对正常恒星 (${nearNormalStar.x},${nearNormalStar.y}) 部署【戴森球】：HP恢复至 ${ship.hp}，获得 2.0x 加速！`);
        } else if (cmd.item === 'SHIELD') {
          ship.bag.splice(idx, 1);
          cmd.used = true;
          ship.shield += 1;
          logs.push(`[T${sim.tick}] 开启【护盾】，当前护盾层数：${ship.shield}`);
        } else if (cmd.item === 'ACCELERATOR') {
          ship.bag.splice(idx, 1);
          cmd.used = true;
          ship.accelTicks = Math.max(ship.accelTicks, 4);
          logs.push(`[T${sim.tick}] 启动【加速器】，获得 4 时间单位 2.0x 速度（可撞碎小行星带）`);
        } else if (cmd.item === 'SOLAR_SAIL') {
          ship.bag.splice(idx, 1);
          cmd.used = true;
          ship.solarSailTicks = Math.max(ship.solarSailTicks, 5);
          logs.push(`[T${sim.tick}] 展开【太阳帆】，5 时间单位内吸收射线/辐射并转为加速！`);
        } else if (cmd.item === 'PARTICLE') {
          ship.bag.splice(idx, 1);
          cmd.used = true;
          const pDir = cmd.dir != null ? cmd.dir : (ORTHO_DIRS.includes(ship.heading) ? ship.heading : 2);
          const pObj = {
            x: ship.x,
            y: ship.y,
            dir: pDir,
            alive: true,
            justTeleported: false,
            trail: [{ x: ship.x, y: ship.y }]
          };
          sim.particles.push(pObj);
          sim.particleTrails.push(pObj.trail);
          logs.push(`[T${sim.tick}] 从 (${x},${y}) 朝 ${DIRS[pDir].label} 发射【恒星引爆粒子】`);
        } else if (cmd.item === 'WARP') {
          ship.bag.splice(idx, 1);
          cmd.used = true;
          const { dx, dy } = DIRS[ship.heading];
          const nx = ship.x + dx * 2;
          const ny = ship.y + dy * 2;
          if (!inBounds(state, nx, ny)) {
            ship.alive = false;
            sim.finished = true;
            logs.push(`[T${sim.tick}] 空间跃迁冲出星图边界 (${nx},${ny})，失联！`);
            return;
          }
          ship.x = nx;
          ship.y = ny;
          ship.trail.push({ x: nx, y: ny });
          logs.push(`[T${sim.tick}] 触发【空间跃迁器】跨越 2 格瞬移至 (${nx},${ny})！`);
          resolveShipTile(sim, ship.x - dx * 2, ship.y - dy * 2, true);
        } else if (cmd.item === 'BEACON') {
          ship.bag.splice(idx, 1);
          cmd.used = true;
          // Place beacon on target tile or current tile armed for next entry
          const bx = cmd.targetX != null ? cmd.targetX : x;
          const by = cmd.targetY != null ? cmd.targetY : y;
          const pullDx = cmd.pullDx != null ? cmd.pullDx : DIRS[(ship.heading + 2) % 8].dx;
          const pullDy = cmd.pullDy != null ? cmd.pullDy : DIRS[(ship.heading + 2) % 8].dy;
          sim.beacons.push({
            x: bx,
            y: by,
            pullX: bx + pullDx,
            pullY: by + pullDy,
            active: true,
            skipShipOnce: (bx === x && by === y)
          });
          logs.push(`[T${sim.tick}] 在 (${bx},${by}) 部署【引力信标】（偏转牵引方向已设定）`);
        }
      }
    }
  }

  function resolveShipTile(sim, prevX, prevY, fromWarp) {
    const { ship, state, logs } = sim;
    if (!ship.alive || sim.finished) return;

    // 1. Check Wormhole
    const wh = state.bodies.find(b => !b.destroyed && b.type === 'wormhole' && b.x === ship.x && b.y === ship.y);
    if (wh && !ship.justTeleported) {
      const partner = state.bodies.find(b => !b.destroyed && b.type === 'wormhole' && b.pairId === wh.pairId && b._id !== wh._id);
      if (partner) {
        ship.x = partner.x;
        ship.y = partner.y;
        ship.justTeleported = true;
        ship.trail.push({ x: ship.x, y: ship.y });
        logs.push(`[T${sim.tick}] 穿过虫洞 ${wh.pairId} 瞬移至 (${ship.x},${ship.y})！`);
        scanRadar(state, ship, sim.discovered);
      }
    } else {
      ship.justTeleported = false;
    }

    // 2. Planet pickup
    for (const b of state.bodies) {
      if (!b.destroyed && b.type === 'planet' && !b.looted && b.x === ship.x && b.y === ship.y) {
        const meta = ITEM_META[b.item];
        if (meta && meta.autoOnPickup) {
          b.looted = true;
          if (b.item === 'ACCELERATOR') {
            ship.accelTicks = Math.max(ship.accelTicks, meta.duration || 4);
            logs.push(`[T${sim.tick}] 飞越行星 (${b.x},${b.y})，拾取【加速器】并立即激活！获得持续 ${meta.duration || 4} 单位的 2.0x 加速`);
          } else if (b.item === 'SHIELD') {
            ship.shield += 1;
            logs.push(`[T${sim.tick}] 飞越行星 (${b.x},${b.y})，拾取【护盾】并自动开启！（当前护盾：${ship.shield} 层）`);
          }
          continue;
        }
        if (ship.bag.length < ship.bagCapacity) {
          b.looted = true;
          ship.bag.push(b.item);
          logs.push(`[T${sim.tick}] 飞越行星 (${b.x},${b.y})，拾取【${meta.name}】存入背包`);
        } else {
          logs.push(`[T${sim.tick}] 飞越行星 (${b.x},${b.y})，但背包已满无法拾取`);
        }
      }
    }

    // 3. Target arrival check (either arrival or destruction is always valid)
    if (ship.x === state.target.x && ship.y === state.target.y) {
      ship.won = true;
      ship.winType = 'arrival';
      sim.finished = true;
      logs.push(`[T${sim.tick}] 成功抵达目标跃迁点 (${state.target.x},${state.target.y})，潜行渗透胜利！`);
      return;
    }

    // 4. Lethal collisions (Black hole center, Star center, Neutron center, Red Giant 5-tile Cross)
    for (const b of state.bodies) {
      if (b.destroyed) continue;
      if (b.type === 'blackhole' && b.x === ship.x && b.y === ship.y) {
        ship.alive = false;
        sim.finished = true;
        logs.push(`[T${sim.tick}] 飞船坠入黑洞事件视界 (${b.x},${b.y})，瞬间毁灭！`);
        return;
      }
      if ((b.type === 'star' || b.type === 'whitedwarf' || b.type === 'neutron') && b.x === ship.x && b.y === ship.y) {
        ship.alive = false;
        sim.finished = true;
        logs.push(`[T${sim.tick}] 飞船撞入恒星/中子星核心 (${b.x},${b.y})，坠毁！`);
        return;
      }
      if (b.type === 'redgiant' && (Math.abs(ship.x - b.x) + Math.abs(ship.y - b.y) <= 1)) {
        ship.alive = false;
        sim.finished = true;
        logs.push(`[T${sim.tick}] 飞船闯入红巨星高温十字本体 (${ship.x},${ship.y})，气化坠毁！`);
        return;
      }
    }

    // 5. Asteroid Belt collision
    const ast = state.bodies.find(b => !b.destroyed && b.type === 'asteroid' && b.x === ship.x && b.y === ship.y);
    if (ast) {
      if (ship.accelTicks > 0) {
        ast.destroyed = true;
        ship.destroyedCount += 1;
        logs.push(`[T${sim.tick}] 加速冲撞！直接粉碎小行星带 (${ast.x},${ast.y})`);
      } else {
        applyDamage(sim, 1, '小行星带撞击');
        if (!ship.alive) return;
        ship.x = prevX;
        ship.y = prevY;
        ship.heading = (ship.heading + 4) % 8;
        ship.trail.push({ x: ship.x, y: ship.y });
        logs.push(`[T${sim.tick}] 被小行星带弹回至 (${ship.x},${ship.y}) 并反向`);
      }
    }

    // 6. Comet head collision
    const comet = state.bodies.find(b => !b.destroyed && b.type === 'comet' && b.x === ship.x && b.y === ship.y);
    if (comet) {
      applyDamage(sim, 1, '周期彗星彗核撞击');
      if (!ship.alive) return;
    }

    // 7. Black Hole gravity deflection (on non-center tiles)
    const bh = getBlackHoleAt(state, ship.x, ship.y);
    if (bh && !(bh.x === ship.x && bh.y === ship.y)) {
      const newDir = turnToward(ship.heading, ship.x, ship.y, bh.x, bh.y);
      if (newDir !== ship.heading) {
        logs.push(`[T${sim.tick}] 进入黑洞 (${bh.x},${bh.y}) 引力圈 (${ship.x},${ship.y})：航向偏转 45° → ${DIRS[newDir].label}，速度降至 0.5x`);
        ship.heading = newDir;
      } else {
        logs.push(`[T${sim.tick}] 处于黑洞引力圈 (${ship.x},${ship.y})：速度维持 0.5x`);
      }
    }

    // 8. Gravity Beacon deflection
    for (const bc of sim.beacons) {
      if (!bc.active || bc.x !== ship.x || bc.y !== ship.y) continue;
      if (bc.skipShipOnce) {
        bc.skipShipOnce = false;
        continue;
      }
      const newDir = turnToward(ship.heading, ship.x, ship.y, bc.pullX, bc.pullY);
      bc.active = false;
      ship.heading = newDir;
      logs.push(`[T${sim.tick}] 触发引力信标 (${bc.x},${bc.y})：航向偏转 45° → ${DIRS[newDir].label}`);
    }

    // 9. White Dwarf 3x3 radiation aura (unless suppressed by Comet tail)
    for (const b of state.bodies) {
      if (b.destroyed || b.type !== 'whitedwarf') continue;
      if (Math.abs(ship.x - b.x) <= 1 && Math.abs(ship.y - b.y) <= 1 && !(b.x === ship.x && b.y === ship.y)) {
        if (isCometShieldingAt(state, ship.x, ship.y)) {
          logs.push(`[T${sim.tick}] 彗尾遮蔽生效！免疫了白矮星 (${b.x},${b.y}) 的高温辐射`);
        } else if (ship.solarSailTicks > 0) {
          ship.accelTicks = Math.max(ship.accelTicks, 3);
          logs.push(`[T${sim.tick}] 太阳帆吸收白矮星 (${b.x},${b.y}) 辐射，转化为 2.0x 加速！`);
        } else {
          applyDamage(sim, 1, '白矮星高温辐射');
          if (!ship.alive) return;
        }
      }
    }

    // Record if ship stepped into post-explosion radiation zone this tick
    if (sim.radiationTiles.has(keyOf(ship.x, ship.y))) {
      sim.enteredRadiationThisTick = true;
    }

    // Execute any node commands on landing tile (if not already from warp onto same tile)
    if (!fromWarp) {
      executeCommandsAt(sim, ship.x, ship.y);
    }
  }

  function stepParticleOneTile(sim, p) {
    const { state, logs } = sim;
    if (!p.alive) return;
    const { dx, dy } = DIRS[p.dir];
    const nx = p.x + dx;
    const ny = p.y + dy;
    if (!inBounds(state, nx, ny)) {
      p.alive = false;
      return;
    }
    p.x = nx;
    p.y = ny;
    p.trail.push({ x: nx, y: ny });

    // Wormhole teleport
    const wh = state.bodies.find(b => !b.destroyed && b.type === 'wormhole' && b.x === p.x && b.y === p.y);
    if (wh && !p.justTeleported) {
      const partner = state.bodies.find(b => !b.destroyed && b.type === 'wormhole' && b.pairId === wh.pairId && b._id !== wh._id);
      if (partner) {
        p.x = partner.x;
        p.y = partner.y;
        p.justTeleported = true;
        p.trail.push({ x: p.x, y: p.y });
        logs.push(`[T${sim.tick}] 引爆粒子穿过虫洞 ${wh.pairId} 从 (${p.x},${p.y}) 射出！`);
      }
    } else {
      p.justTeleported = false;
    }

    // Red Giant: passes through outer 4 arms, ONLY detonates on 1-tile Center Core!
    const rgCenter = getRedGiantCenterAt(state, p.x, p.y);
    if (rgCenter) {
      p.alive = false;
      rgCenter.destroyed = true;
      sim.ship.destroyedCount += 1;
      logs.push(`[T${sim.tick}] 引爆粒子穿透气壳精准命中红巨星核心 (${rgCenter.x},${rgCenter.y})！触发 13 格超新星！`);
      triggerExplosion(sim, rgCenter.x, rgCenter.y, 'diamond13', 'redgiant');
      return;
    }

    // White Dwarf interaction
    const wd = state.bodies.find(b => !b.destroyed && b.type === 'whitedwarf' && b.x === p.x && b.y === p.y);
    if (wd) {
      if (wd.refract === 'cw') {
        p.dir = (p.dir + 2) % 8;
        logs.push(`[T${sim.tick}] 引爆粒子经白矮星 (${wd.x},${wd.y}) 折射 90° → ${DIRS[p.dir].label}`);
      } else if (wd.refract === 'ccw') {
        p.dir = (p.dir + 6) % 8;
        logs.push(`[T${sim.tick}] 引爆粒子经白矮星 (${wd.x},${wd.y}) 折射 90° → ${DIRS[p.dir].label}`);
      } else {
        p.alive = false;
        triggerExplosion(sim, wd.x, wd.y, 'square3x3', 'whitedwarf');
        return;
      }
    }

    // Blocking obstacles (Normal star, Asteroid, Neutron star, Black hole center)
    const blocker = state.bodies.find(b =>
      !b.destroyed && b.x === p.x && b.y === p.y &&
      (b.type === 'star' || b.type === 'asteroid' || b.type === 'neutron' || b.type === 'blackhole')
    );
    if (blocker) {
      p.alive = false;
      logs.push(`[T${sim.tick}] 引爆粒子撞击 (${p.x},${p.y}) 障碍耗散`);
      return;
    }

    // Black Hole gravity deflection on particle
    const bh = getBlackHoleAt(state, p.x, p.y);
    if (bh && !(bh.x === p.x && bh.y === p.y)) {
      const newDir = turnToward(p.dir, p.x, p.y, bh.x, bh.y);
      if (newDir !== p.dir) {
        p.dir = newDir;
        logs.push(`[T${sim.tick}] 引爆粒子受黑洞 (${bh.x},${bh.y}) 引力偏转 45° → ${DIRS[newDir].label}`);
      }
    }

    // Gravity Beacon deflection on particle
    for (const bc of sim.beacons) {
      if (!bc.active || bc.x !== p.x || bc.y !== p.y) continue;
      const newDir = turnToward(p.dir, p.x, p.y, bc.pullX, bc.pullY);
      bc.active = false;
      p.dir = newDir;
      logs.push(`[T${sim.tick}] 引爆粒子触发引力信标 (${bc.x},${bc.y})：偏转 45° → ${DIRS[newDir].label}`);
    }
  }

  function stepSimulation(sim) {
    if (sim.finished) return sim;
    const { state, ship, logs } = sim;
    sim.tick += 1;
    sim.explosions = [];
    sim.enteredRadiationThisTick = false;
    const hadAccelAtStart = ship.accelTicks > 0;
    const hadSailAtStart = ship.solarSailTicks > 0;

    if (sim.tick > 80) {
      ship.alive = false;
      sim.finished = true;
      logs.push(`[T${sim.tick}] 航行超时（超过 80 时间单位），任务中止！`);
      return sim;
    }

    // 1. Initial tick commands (e.g., at start tile on T1)
    if (sim.tick === 1) {
      executeCommandsAt(sim, ship.x, ship.y);
      scanRadar(state, ship, sim.discovered);
      if (sim.finished) return sim;
    }

    // 2. Comets advance 1 tile along orbit
    for (const b of state.bodies) {
      if (b.destroyed || b.type !== 'comet' || !b.orbit || b.orbit.length === 0) continue;
      b.tail = [{ x: b.x, y: b.y }].concat((b.tail || []).slice(0, 1));
      b.orbitIndex = (b.orbitIndex + 1) % b.orbit.length;
      b.x = b.orbit[b.orbitIndex].x;
      b.y = b.orbit[b.orbitIndex].y;
    }

    // 3. Ship movement
    const inBH = !!getBlackHoleAt(state, ship.x, ship.y);
    let speed = 1.0;
    if (inBH) speed *= 0.5;
    if (ship.accelTicks > 0) speed *= 2.0;

    ship.moveAccum += speed;
    while (ship.moveAccum >= 1.0 - 1e-9 && ship.alive && !sim.finished) {
      ship.moveAccum -= 1.0;
      const prevX = ship.x;
      const prevY = ship.y;
      const { dx, dy } = DIRS[ship.heading];
      const nx = ship.x + dx;
      const ny = ship.y + dy;
      if (!inBounds(state, nx, ny)) {
        ship.alive = false;
        sim.finished = true;
        logs.push(`[T${sim.tick}] 飞船驶出星图边界 (${nx},${ny})，航行失败！`);
        break;
      }
      ship.x = nx;
      ship.y = ny;
      ship.trail.push({ x: nx, y: ny });
      scanRadar(state, ship, sim.discovered);
      resolveShipTile(sim, prevX, prevY, false);
    }

    // 4. Particles advance (2 tiles per tick so particles outrun ship cleanly)
    for (const p of sim.particles) {
      if (!p.alive) continue;
      for (let s = 0; s < 2; s++) {
        if (!p.alive) break;
        stepParticleOneTile(sim, p);
      }
    }
    sim.particles = sim.particles.filter(p => p.alive);

    // 5. Refresh beams before any early victory return so destroyed Neutron Stars emit no stale rays
    sim.beams = computeNeutronBeams(state, sim.tick);

    // Target core destroyed victory check
    if (state.target.destroyed && ship.alive && !sim.finished) {
      ship.won = true;
      ship.winType = 'destruction';
      sim.finished = true;
      logs.push(`[T${sim.tick}] 目标核心已被彻底摧毁，暴力破阵胜利！`);
      return sim;
    }

    // 6. Neutron star beams & post-explosion radiation check
    if (ship.alive && !sim.finished && sim.beams.beamTiles.has(keyOf(ship.x, ship.y))) {
      if (ship.solarSailTicks > 0) {
        ship.accelTicks = Math.max(ship.accelTicks, 3);
        logs.push(`[T${sim.tick}] 太阳帆捕获中子星高能射线！免疫伤害并转化为 2.0x 加速！`);
      } else {
        applyDamage(sim, 1, '中子星高能射线');
      }
    }

    const inRadNow = sim.enteredRadiationThisTick || sim.radiationTiles.has(keyOf(ship.x, ship.y));
    if (ship.alive && !sim.finished && inRadNow) {
      if (ship.solarSailTicks > 0) {
        ship.accelTicks = Math.max(ship.accelTicks, 3);
        logs.push(`[T${sim.tick}] 太阳帆吸收爆炸残余辐射！免疫伤害并转化为 2.0x 加速！`);
      } else {
        applyDamage(sim, 1, '爆炸残余辐射');
      }
    }

    // 7. Tick down durations only if active at tick start (so activation tick doesn't eat 1 unit)
    if (hadAccelAtStart && ship.accelTicks > 0) ship.accelTicks -= 1;
    if (hadSailAtStart && ship.solarSailTicks > 0) ship.solarSailTicks -= 1;

    // Final target destroyed check in case chain reaction happened
    if (state.target.destroyed && ship.alive && !sim.finished) {
      ship.won = true;
      ship.winType = 'destruction';
      sim.finished = true;
      logs.push(`[T${sim.tick}] 目标核心已被连锁超新星摧毁，暴力破阵胜利！`);
    }

    return sim;
  }

  function simulatePreview(levelDef, plan, discoveredSet) {
    // Runs a preview using ONLY discovered entities (or full map in bright mode)
    const filteredDef = Object.assign({}, levelDef, {
      nightMode: false,
      bodies: levelDef.bodies.filter((b, idx) => {
        if (!levelDef.nightMode) return true;
        const k = keyOf(b.x, b.y);
        if (!discoveredSet.has(k)) return false;
        // If star identity is not yet discovered, hide Red Giant outer arms & White Dwarf aura by treating as unknown normal star
        if ((b.type === 'redgiant' || b.type === 'whitedwarf') && !discoveredSet.has('ident:b' + idx)) {
          return true;
        }
        return true;
      }).map((b, idx) => {
        if (levelDef.nightMode && (b.type === 'redgiant' || b.type === 'whitedwarf') && !discoveredSet.has('ident:b' + idx)) {
          return Object.assign({}, b, { type: 'star' });
        }
        return b;
      })
    });
    const sim = createSimulation(filteredDef, plan, discoveredSet);
    for (let i = 0; i < 45 && !sim.finished; i++) {
      stepSimulation(sim);
    }
    return {
      shipTrail: sim.ship.trail,
      particleTrails: sim.particleTrails,
      won: sim.ship.won,
      winType: sim.ship.winType,
      alive: sim.ship.alive
    };
  }

  const api = {
    DIRS,
    ORTHO_DIRS,
    ITEM_META,
    keyOf,
    createSimulation,
    stepSimulation,
    simulatePreview,
    getInitialDiscovered,
    computeNeutronBeams,
    getNeutronPhase,
    getNeutronCycleInfo
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    global.GameEngine = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
