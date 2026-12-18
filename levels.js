(function (global) {
  'use strict';

  const LEVELS = [
    {
      id: 'T-01',
      name: 'T-01《星海启航》',
      category: '教学关 1/7',
      isTutorial: true,
      summary: '认识【正常恒星】、【行星】、【中子星】与【护盾】的基础运作',
      guideCards: [
        {
          title: '如何规划航线（拖拽与右键菜单）',
          body: '• 【左键按住拖动】：在起点拖动设定初始发射方向；在任意路径格拖动可放置【转向指令】（每格最多 1 次转向，教学关有固定转向次数限制）。\n• 【右键点击路径格】：弹出菜单，在该路径点部署道具触发指令或取消转向。\n• 教学关固定开启轨迹预览线，方便对照机制理解航线变化。'
        },
        {
          title: '本关天体与道具说明',
          body: '• 【正常恒星】：实心障碍，撞上会坠毁。\n• 【中子星】：按标注周期（如每 3 单位）在上下/左右两极轮替发射高能射线，命中扣 1 HP。\n• 【行星】：安全飞越即可获得星球上的道具。\n• 【护盾】：飞越行星拾取后**自动开启**（不占背包，无需右键触发），可抵消下 1 次射线或其他伤害，触发抵伤后消失。'
        }
      ],
      cols: 7,
      rows: 5,
      start: { x: 0, y: 2 },
      target: { x: 6, y: 2 },
      defaultLaunchDir: 1, // NE
      initialHp: 1,
      maxHp: 3,
      bagCapacity: 3,
      nightMode: false,
      turnBudget: 2,
      bodies: [
        { type: 'star', x: 3, y: 2 },
        { type: 'star', x: 3, y: 3 },
        { type: 'star', x: 3, y: 4 },
        { type: 'planet', x: 2, y: 1, item: 'SHIELD' },
        { type: 'neutron', x: 4, y: 0, period: 3, phaseOffset: 1 }
      ]
    },
    {
      id: 'T-02',
      name: 'T-02《日冕加速》',
      category: '教学关 2/7',
      isTutorial: true,
      summary: '认识【加速器】即拾即用、【戴森球】与【小行星带】冲撞破障',
      guideCards: [
        {
          title: '小行星带与 2.0x 加速破障',
          body: '• 【小行星带】：普通速度飞船撞上会扣 1 HP 并弹回；但处于【2.0x 加速状态】时可直接撞碎小行星带开路！'
        },
        {
          title: '加速器（即拾即用）与戴森球（路径触发）',
          body: '• 【加速器】：飞越行星拾取后立即触发（不占背包），持续 4 个时间单位获得 2.0x 加速！\n• 【戴森球】：收入背包后，必须在【正常恒星】周围 3×3 范围内的路径格右键部署触发，恢复 1 HP 并再获得持续 4 个时间单位的 2.0x 加速。'
        }
      ],
      cols: 12,
      rows: 6,
      start: { x: 0, y: 3 },
      target: { x: 11, y: 3 },
      defaultLaunchDir: 2, // E
      initialHp: 2,
      maxHp: 3,
      bagCapacity: 3,
      nightMode: false,
      turnBudget: 0,
      bodies: [
        { type: 'planet', x: 1, y: 3, item: 'ACCELERATOR' },
        { type: 'asteroid', x: 3, y: 3 },
        { type: 'planet', x: 4, y: 3, item: 'DYSON' },
        { type: 'star', x: 5, y: 2 },
        { type: 'asteroid', x: 10, y: 3 }
      ]
    },
    {
      id: 'T-03',
      name: 'T-03《深渊弹弓》',
      category: '教学关 3/7',
      isTutorial: true,
      summary: '认识【黑洞】45°连续偏转与【空间跃迁器】跨障',
      guideCards: [
        {
          title: '黑洞引力圈与免费变向',
          body: '• 【黑洞中心】：进入即死，且免疫任何超新星爆炸。\n• 【黑洞引力圈】：每进入引力圈 1 格，飞船（或引爆粒子）速度降为 0.5x，并被强制向黑洞中心方向偏转 45°——擦边经过即可不耗费转向次数完成大角度甩尾！'
        },
        {
          title: '空间跃迁器',
          body: '• 【空间跃迁器】：右键路径格部署后，飞船经过该格时立即沿当前航向向前跨过 2 格，直接跳过中间 1 格的障碍或黑洞中心格。'
        }
      ],
      cols: 9,
      rows: 7,
      start: { x: 4, y: 0 },
      target: { x: 8, y: 0 },
      defaultLaunchDir: 5, // SW
      initialHp: 3,
      maxHp: 3,
      bagCapacity: 3,
      nightMode: false,
      turnBudget: 0,
      bodies: [
        { type: 'star', x: 7, y: 0 },
        { type: 'star', x: 8, y: 1 },
        { type: 'blackhole', x: 3, y: 3, radius: 1 },
        { type: 'blackhole', x: 7, y: 1, radius: 1 },
        { type: 'planet', x: 5, y: 3, item: 'WARP' }
      ]
    },
    {
      id: 'T-04',
      name: 'T-04《超新星交响》',
      category: '教学关 4/7',
      isTutorial: true,
      summary: '认识【红巨星】5格气壳 vs 1格核心、【引爆粒子】与【中子星】连锁',
      guideCards: [
        {
          title: '红巨星：5格气壳 vs 1格聚变核心',
          body: '• 【红巨星】占据 5 格十字范围：外层 4 格为膨大高温气壳，会挡住飞船并导致坠毁。\n• 但【引爆粒子】会直接穿透外层气壳，只有精准命中中心 1 格核心才会触发 13 格超新星爆炸！'
        },
        {
          title: '目标核心规则、连锁与残余辐射',
          body: '• 任意关卡的目标核心【直接抵达】或【爆炸摧毁】均可通关！\n• 右键路径格部署【引爆粒子】并指定 4 个正交方向之一；13 格超新星若炸毁【中子星】，中子星还会引发二次 13 格连锁爆炸并立刻停止射线。\n• 危险提示：爆炸瞬间若飞船处于爆炸范围内会立即死亡；爆炸后范围会永久留下【辐射区】，飞船进入每时间单位扣 1 血！'
        }
      ],
      cols: 9,
      rows: 7,
      start: { x: 1, y: 0 },
      target: { x: 8, y: 4 },
      defaultLaunchDir: 4, // S
      initialHp: 3,
      maxHp: 3,
      bagCapacity: 3,
      nightMode: false,
      turnBudget: 0,
      bodies: [
        { type: 'planet', x: 1, y: 1, item: 'PARTICLE' },
        { type: 'redgiant', x: 7, y: 2 },
        { type: 'neutron', x: 7, y: 4, period: 2, phaseOffset: 0 },
        { type: 'asteroid', x: 7, y: 5 },
        { type: 'asteroid', x: 8, y: 3 },
        { type: 'asteroid', x: 8, y: 5 }
      ]
    },
    {
      id: 'T-05',
      name: 'T-05《星云与极光》',
      category: '教学关 5/7',
      isTutorial: true,
      summary: '认识【白矮星】3×3辐射、【星云】隐身、【太阳帆】与【周期彗星】',
      guideCards: [
        {
          title: '星云遮蔽与白矮星辐射',
          body: '• 【星云】：可安全穿越，并完全吸收阻挡中子星的高能射线。\n• 【白矮星】：周围 3×3 范围存在持续高温辐射，进入或停留会扣减护盾或生命值。'
        },
        {
          title: '太阳帆（持续5单位）与周期彗星',
          body: '• 【太阳帆】：右键路径格部署，激活后持续 5 个时间单位免疫中子星射线与白矮星辐射，并将每次吸收转化为 3 单位的 2.0x 加速！\n• 【周期彗星】：沿虚线轨道每单位移动 1 格，彗尾经过之处可短暂遮蔽射线并熄灭白矮星辐射。'
        }
      ],
      cols: 10,
      rows: 7,
      start: { x: 0, y: 3 },
      target: { x: 9, y: 3 },
      defaultLaunchDir: 2, // E
      initialHp: 3,
      maxHp: 3,
      bagCapacity: 3,
      nightMode: false,
      turnBudget: 0,
      bodies: [
        { type: 'planet', x: 1, y: 3, item: 'SOLAR_SAIL' },
        { type: 'neutron', x: 3, y: 0, period: 1, phaseOffset: 0 },
        { type: 'nebula', x: 3, y: 2 },
        { type: 'nebula', x: 3, y: 3 },
        { type: 'whitedwarf', x: 5, y: 2 },
        { type: 'neutron', x: 8, y: 0, period: 1, phaseOffset: 0 },
        {
          type: 'comet',
          x: 8, y: 2,
          orbitIndex: 0,
          orbit: [
            { x: 8, y: 2 }, { x: 8, y: 1 }, { x: 7, y: 1 }, { x: 7, y: 2 },
            { x: 7, y: 3 }, { x: 7, y: 4 }, { x: 8, y: 4 }, { x: 8, y: 3 }
          ]
        }
      ]
    },
    {
      id: 'T-06',
      name: 'T-06《爱因斯坦桥》',
      category: '教学关 6/7',
      isTutorial: true,
      summary: '认识【虫洞】保向瞬移与【引力信标】人工偏转粒子曲射',
      guideCards: [
        {
          title: '虫洞（爱因斯坦-罗森桥）',
          body: '• 【虫洞】成对出现（如 A ↔ A）：飞船或引爆粒子进入其中一端后，会保持完全相同的方向与速度从另一端穿出，可用于越过严密的小行星防线。'
        },
        {
          title: '引力信标（人工 45° 偏转）',
          body: '• 【引力信标】：右键路径格部署并指定牵引方向后，飞船离开该格时信标即进入待机；下次有引爆粒子或飞船经过该格时，将被强制偏转 45°！'
        }
      ],
      cols: 10,
      rows: 8,
      start: { x: 2, y: 0 },
      target: { x: 9, y: 6 },
      defaultLaunchDir: 4, // S
      initialHp: 3,
      maxHp: 3,
      bagCapacity: 3,
      nightMode: false,
      turnBudget: 0,
      bodies: [
        { type: 'planet', x: 2, y: 1, item: 'BEACON' },
        { type: 'planet', x: 2, y: 3, item: 'PARTICLE' },
        { type: 'wormhole', x: 4, y: 0, pairId: 'A' },
        { type: 'wormhole', x: 6, y: 7, pairId: 'A' },
        { type: 'redgiant', x: 8, y: 5 },
        { type: 'asteroid', x: 5, y: 4 }, { type: 'asteroid', x: 5, y: 5 },
        { type: 'asteroid', x: 5, y: 6 }, { type: 'asteroid', x: 5, y: 7 },
        { type: 'asteroid', x: 6, y: 4 }, { type: 'asteroid', x: 7, y: 4 },
        { type: 'asteroid', x: 9, y: 4 }
      ]
    },
    {
      id: 'T-07',
      name: 'T-07《盲航先知》',
      category: '教学关 7/7 · 黑夜模式',
      isTutorial: true,
      summary: '体验【黑夜迷雾】、13格雷达（星云内3×3）与失败保留情报',
      guideCards: [
        {
          title: '黑夜模式迷雾规则',
          body: '• 开局仅显示中子星与外观完全相同的未知恒星中心（红巨星气壳、白矮星辐射区与未探明区域的射线均隐藏）。\n• 飞船携带 13 格十字雷达（进入【星云】内时缩为 3×3），扫过即可识别恒星真实身份与隐藏天体。'
        },
        {
          title: '探路与永久情报',
          body: '• 即使飞船在探索途中坠毁，本轮雷达扫出的所有单位与恒星类型都会永久保留在星图上，尝试次数 +1。先派探路航线摸清星图，再规划正式通关路线！'
        }
      ],
      cols: 9,
      rows: 7,
      start: { x: 0, y: 3 },
      target: { x: 8, y: 3 },
      defaultLaunchDir: 2, // E
      initialHp: 3,
      maxHp: 3,
      bagCapacity: 3,
      nightMode: true,
      turnBudget: 2,
      bodies: [
        { type: 'redgiant', x: 3, y: 3 },
        { type: 'whitedwarf', x: 5, y: 1 },
        { type: 'star', x: 5, y: 4 },
        { type: 'neutron', x: 6, y: 0, period: 2, phaseOffset: 0 },
        { type: 'blackhole', x: 2, y: 1, radius: 1 },
        { type: 'planet', x: 1, y: 4, item: 'SHIELD' },
        { type: 'nebula', x: 3, y: 6 },
        { type: 'nebula', x: 4, y: 6 },
        { type: 'nebula', x: 5, y: 6 },
        { type: 'planet', x: 6, y: 5, item: 'DYSON' }
      ]
    },
    {
      id: 'B-01',
      name: 'B-01《双星峡谷》',
      category: '双路线进阶蓝图',
      isTutorial: false,
      summary: '支持难度分级！同时存在【潜行抵达】与【暴力摧毁】两条过关路线',
      guideCards: [
        {
          title: '双目标自由攻略与难度分级',
          body: '• 本关为进阶实战关卡：目标核心既可【潜行抵达】，也可【引爆红巨星连锁摧毁】。\n• 右上角可切换难度：简单模式提供充裕转向并开启轨迹预览线；标准/硬核模式关闭预览线，硬核模式限制为 0 次转向，必须活用黑洞引力弹弓！'
        }
      ],
      cols: 10,
      rows: 8,
      start: { x: 1, y: 3 },
      target: { x: 9, y: 5 },
      defaultLaunchDir: 3, // SE
      initialHp: 3,
      maxHp: 3,
      bagCapacity: 3,
      nightMode: false,
      turnBudgets: { easy: 6, normal: 2, hard: 0 },
      bodies: [
        { type: 'blackhole', x: 4, y: 4, radius: 1 },
        { type: 'planet', x: 4, y: 2, item: 'PARTICLE' },
        { type: 'redgiant', x: 8, y: 2 },
        { type: 'neutron', x: 8, y: 4, period: 3, phaseOffset: 1 },
        { type: 'neutron', x: 6, y: 5, period: 2, phaseOffset: 0 },
        { type: 'nebula', x: 3, y: 6 },
        { type: 'nebula', x: 4, y: 6 },
        { type: 'star', x: 6, y: 7 },
        { type: 'planet', x: 7, y: 6, item: 'SHIELD' },
        { type: 'asteroid', x: 5, y: 5 },
        { type: 'asteroid', x: 6, y: 4 },
        { type: 'asteroid', x: 6, y: 3 }
      ]
    }
  ];

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = LEVELS;
  } else {
    global.GAME_LEVELS = LEVELS;
  }
})(typeof window !== 'undefined' ? window : globalThis);
