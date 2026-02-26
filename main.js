const TILE_W = 44;
const TILE_H = 22;
const ELEVATION = 8;
const PIXEL_SCALE = 3;
const MAP_W = 18;
const MAP_H = 14;

const TERRAIN = {
  grass: { top: "#7fba58", edge: "#4f7e33", walkable: true },
  dirt: { top: "#bd9659", edge: "#8b6535", walkable: true },
  stone: { top: "#9a9f9d", edge: "#6c716f", walkable: true },
  water: { top: "#57a7de", edge: "#2f6f9b", walkable: false },
  cliff: { top: "#8a836f", edge: "#5f594a", walkable: false },
};

const DIRECTIONS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function keyOf(x, y) {
  return `${x},${y}`;
}

function abilityMod(score) {
  return Math.floor((score - 10) / 2);
}

function rollDie(sides) {
  return 1 + Math.floor(Math.random() * sides);
}

function rollDice(expr) {
  const [countStr, sidesStr] = expr.toLowerCase().split("d");
  const count = Number.parseInt(countStr, 10);
  const sides = Number.parseInt(sidesStr, 10);
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    total += rollDie(sides);
  }
  return total;
}

function manhattan(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function createActor(spec) {
  return {
    id: spec.id,
    name: spec.name,
    x: spec.x,
    y: spec.y,
    color: spec.color,
    team: spec.team,
    kind: spec.kind,
    hp: spec.hp,
    maxHp: spec.hp,
    ac: spec.ac,
    attackBonus: spec.attackBonus,
    damage: spec.damage,
    damageBonus: spec.damageBonus,
    speed: spec.speed ?? 3,
    stats: spec.stats,
    skills: spec.skills ?? {},
    dialogueKey: spec.dialogueKey ?? null,
    alive: true,
    visible: true,
    hostile: false,
  };
}

function createWorldMap() {
  const tiles = [];
  const wallTiles = new Set();
  const treeTiles = new Set();
  const rubbleTiles = new Set();
  const flowerTiles = new Set();

  for (let y = 0; y < MAP_H; y += 1) {
    const row = [];
    for (let x = 0; x < MAP_W; x += 1) {
      const terrain = x === 0 || y === 0 || x === MAP_W - 1 || y === MAP_H - 1 ? "cliff" : "grass";
      row.push({ terrain, height: terrain === "cliff" ? 1 : 0 });
    }
    tiles.push(row);
  }

  for (let y = 8; y <= 12; y += 1) {
    tiles[y][6].terrain = "dirt";
    tiles[y][7].terrain = "dirt";
    tiles[y][8].terrain = "dirt";
  }

  for (let x = 5; x <= 12; x += 1) {
    tiles[7][x].terrain = "stone";
    if (x !== 7 && x !== 8) {
      wallTiles.add(keyOf(x, 7));
    }
  }

  for (let y = 2; y <= 6; y += 1) {
    tiles[y][10].terrain = "dirt";
    tiles[y][11].terrain = "dirt";
    tiles[y][12].terrain = "dirt";
  }

  for (let x = 12; x <= 15; x += 1) {
    tiles[3][x].terrain = "dirt";
    tiles[4][x].terrain = "dirt";
  }

  for (let x = 2; x <= 4; x += 1) {
    for (let y = 2; y <= 4; y += 1) {
      tiles[y][x].terrain = "water";
    }
  }

  [
    [3, 10],
    [4, 9],
    [9, 10],
    [13, 8],
    [14, 6],
    [4, 5],
    [5, 4],
    [15, 10],
  ].forEach(([x, y]) => treeTiles.add(keyOf(x, y)));

  [
    [13, 4],
    [14, 4],
    [13, 5],
  ].forEach(([x, y]) => rubbleTiles.add(keyOf(x, y)));

  [
    [7, 10],
    [8, 10],
    [11, 8],
    [5, 6],
    [9, 4],
    [12, 9],
    [14, 7],
    [4, 8],
  ].forEach(([x, y]) => flowerTiles.add(keyOf(x, y)));

  return {
    tiles,
    wallTiles,
    treeTiles,
    rubbleTiles,
    flowerTiles,
    gateTiles: [
      { x: 7, y: 7 },
      { x: 8, y: 7 },
    ],
    cageDoor: { x: 12, y: 6 },
  };
}

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.sceneCanvas = document.createElement("canvas");
    this.sceneCtx = this.sceneCanvas.getContext("2d");
    this.pixelScale = PIXEL_SCALE;

    this.ctx.imageSmoothingEnabled = false;
    this.sceneCtx.imageSmoothingEnabled = false;

    this.ui = {
      objectives: document.getElementById("objectives"),
      stats: document.getElementById("stats"),
      log: document.getElementById("log"),
      dialoguePanel: document.getElementById("dialogue-panel"),
      dialogueSpeaker: document.getElementById("dialogue-speaker"),
      dialogueText: document.getElementById("dialogue-text"),
      dialogueRoll: document.getElementById("dialogue-roll"),
      dialogueOptions: document.getElementById("dialogue-options"),
      combatControls: document.getElementById("combat-controls"),
      attackBtn: document.getElementById("attack-btn"),
      potionBtn: document.getElementById("potion-btn"),
      endTurnBtn: document.getElementById("end-turn-btn"),
      turnBanner: document.getElementById("turn-banner"),
      tooltip: document.getElementById("tooltip"),
    };

    this.world = createWorldMap();
    this.flags = {
      gateOpen: false,
      miraResolved: false,
      miraAlly: false,
      miraHostile: false,
      rowanResolved: false,
      nyxFreed: false,
      nyxBetrayed: false,
      ambushWarned: false,
      finalEncounterStarted: false,
      finalEncounterWon: false,
      gateSkirmishWon: false,
    };

    this.inventory = { potions: 1 };

    this.objectives = [
      { id: "mira", text: "Speak with Captain Mira at the gate.", done: false },
      { id: "yard", text: "Enter the inner yard.", done: false },
      { id: "rowan", text: "Speak with Elder Rowan by the shrine.", done: false },
      { id: "fate", text: "Decide Nyx's fate.", done: false },
      { id: "ambush", text: "Survive the raider ambush in the north pass.", done: false },
    ];

    this.player = createActor({
      id: "player",
      name: "Warden",
      x: 6,
      y: 11,
      color: "#e7e3c5",
      team: "heroes",
      kind: "player",
      hp: 26,
      ac: 15,
      attackBonus: 5,
      damage: "1d8",
      damageBonus: 3,
      speed: 3,
      stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 14 },
      skills: { persuasion: 2, deception: 1, intimidation: 1, insight: 1 },
    });

    this.npcs = [
      createActor({
        id: "mira",
        name: "Captain Mira",
        x: 6,
        y: 8,
        color: "#d7b28a",
        team: "neutral",
        kind: "npc",
        hp: 18,
        ac: 13,
        attackBonus: 3,
        damage: "1d6",
        damageBonus: 1,
        stats: { str: 12, dex: 12, con: 12, int: 11, wis: 12, cha: 12 },
        dialogueKey: "mira",
      }),
      createActor({
        id: "rowan",
        name: "Elder Rowan",
        x: 10,
        y: 5,
        color: "#f1d7aa",
        team: "neutral",
        kind: "npc",
        hp: 14,
        ac: 10,
        attackBonus: 1,
        damage: "1d4",
        damageBonus: 0,
        stats: { str: 8, dex: 10, con: 10, int: 13, wis: 14, cha: 13 },
        dialogueKey: "rowan",
      }),
      createActor({
        id: "nyx",
        name: "Nyx",
        x: 12,
        y: 5,
        color: "#9ac1cc",
        team: "neutral",
        kind: "npc",
        hp: 16,
        ac: 13,
        attackBonus: 4,
        damage: "1d6",
        damageBonus: 2,
        stats: { str: 10, dex: 16, con: 12, int: 11, wis: 12, cha: 11 },
        dialogueKey: null,
      }),
    ];

    this.dialogues = this.buildDialogues();

    this.camera = { x: 0, y: 0 };
    this.viewport = {
      width: 0,
      height: 0,
      anchorX: 0,
      anchorY: 0,
    };
    this.mouse = { x: 0, y: 0 };

    this.logEntries = [];
    this.pendingInteraction = null;

    this.playerPath = [];
    this.moveCooldown = 0;
    this.stepDelay = 0.14;

    this.activeDialogue = null;

    this.combat = {
      id: null,
      active: false,
      participants: [],
      turnOrder: [],
      turnIndex: 0,
      current: null,
      playerMoves: 0,
      playerAction: false,
      attackMode: false,
      afterWin: null,
      aiHandle: null,
    };

    this.lastTime = performance.now();

    this.bindEvents();
    this.resize();
    this.snapCameraToPlayer();
    this.renderObjectives();
    this.renderStats();
    this.log("You arrive at Emberfall Gate. Captain Mira watches the approach.");

    requestAnimationFrame((ts) => this.loop(ts));
  }

  buildDialogues() {
    return {
      mira: {
        start: "intro",
        nodes: {
          intro: {
            speaker: "Captain Mira",
            text: (game) => {
              if (game.flags.miraResolved) {
                return "You're already cleared. Move before the pass fills with raiders.";
              }
              return "Halt. Emberfall is under siege. Convince me you're worth opening this gate.";
            },
            options: (game) => {
              if (game.flags.miraResolved) {
                return [{ text: "I'll move.", next: "END" }];
              }
              return [
                {
                  text: "[Persuasion DC 12] Let us in. We can hold the pass.",
                  check: { skill: "persuasion", stat: "cha", dc: 12 },
                  success: "persuade_pass",
                  fail: "persuade_fail",
                },
                {
                  text: "[Deception DC 11] We're a relief caravan escort.",
                  check: { skill: "deception", stat: "cha", dc: 11 },
                  success: "deceive_pass",
                  fail: "deceive_fail",
                },
                {
                  text: "[Intimidation DC 14] Open the gate, now.",
                  check: { skill: "intimidation", stat: "str", dc: 14 },
                  success: "intimidate_pass",
                  fail: "intimidate_fail",
                },
                {
                  text: "Not now.",
                  next: "END",
                },
              ];
            },
          },
          persuade_pass: {
            speaker: "Captain Mira",
            text: "That sounded like someone with a plan. Gate crew, open up. If raiders strike, I fight beside you.",
            onEnter: (game) => {
              game.flags.gateOpen = true;
              game.flags.miraResolved = true;
              game.flags.miraAlly = true;
              game.completeObjective("mira");
              game.log("Mira trusts you. Main gate opened and she may aid in the final fight.");
            },
            options: [{ text: "Enter the yard.", next: "END" }],
          },
          persuade_fail: {
            speaker: "Captain Mira",
            text: "Words are cheap. Prove yourself another way.",
            options: [
              {
                text: "Fine. We'll try another approach.",
                next: "intro",
              },
            ],
          },
          deceive_pass: {
            speaker: "Captain Mira",
            text: "Paperwork can wait. You have one chance not to make me regret this.",
            onEnter: (game) => {
              game.flags.gateOpen = true;
              game.flags.miraResolved = true;
              game.completeObjective("mira");
              game.log("Mira lets you through, but keeps her distance.");
            },
            options: [{ text: "Move out.", next: "END" }],
          },
          deceive_fail: {
            speaker: "Captain Mira",
            text: "You almost had me. Try honesty, or leave.",
            options: [{ text: "Let's reset this.", next: "intro" }],
          },
          intimidate_pass: {
            speaker: "Captain Mira",
            text: "You get your gate. Don't expect my shield when the blades come.",
            onEnter: (game) => {
              game.flags.gateOpen = true;
              game.flags.miraResolved = true;
              game.flags.miraHostile = true;
              game.completeObjective("mira");
              game.log("You forced the gate open. Mira refuses to assist later.");
            },
            options: [{ text: "I'll take that risk.", next: "END" }],
          },
          intimidate_fail: {
            speaker: "Captain Mira",
            text: "Steel solves what manners can't. Recruit, test this loudmouth.",
            onEnter: (game) => {
              game.beginGateSkirmish();
            },
            options: [{ text: "Draw weapon.", next: "END" }],
          },
        },
      },
      rowan: {
        start: "intro",
        nodes: {
          intro: {
            speaker: "Elder Rowan",
            text: (game) => {
              if (game.flags.rowanResolved) {
                return "The pass is ahead. Your earlier choice still echoes in these stones.";
              }
              return "This is Nyx, a captured scout. Free her and risk betrayal, or sell her to the garrison. Choose carefully.";
            },
            options: (game) => {
              if (game.flags.rowanResolved) {
                return [{ text: "I understand.", next: "END" }];
              }
              return [
                {
                  text: "[Persuasion DC 12] Release Nyx. We need another blade.",
                  check: { skill: "persuasion", stat: "cha", dc: 12 },
                  success: "free_nyx",
                  fail: "free_fail",
                },
                {
                  text: "Take the bounty. Keep Nyx caged.",
                  next: "betray_nyx",
                },
                {
                  text: "[Insight DC 11] Nyx, what are the raiders planning?",
                  check: { skill: "insight", stat: "wis", dc: 11 },
                  success: "insight_success",
                  fail: "insight_fail",
                },
                {
                  text: "We'll come back.",
                  next: "END",
                },
              ];
            },
          },
          free_nyx: {
            speaker: "Nyx",
            text: "You chose trust. I'll return it in blood and steel when the ambush comes.",
            onEnter: (game) => {
              game.flags.rowanResolved = true;
              game.flags.nyxFreed = true;
              game.completeObjective("rowan");
              game.completeObjective("fate");
              game.log("Nyx joins your side. She will aid you in the final encounter.");
            },
            options: [{ text: "Let's move.", next: "END" }],
          },
          free_fail: {
            speaker: "Elder Rowan",
            text: "Convincing, but not enough. Push harder or choose profit.",
            options: [
              {
                text: "[Intimidation DC 13] Open the cage. Now.",
                check: { skill: "intimidation", stat: "str", dc: 13 },
                success: "free_nyx",
                fail: "betray_nyx",
              },
              { text: "Fine, take the bounty.", next: "betray_nyx" },
            ],
          },
          insight_success: {
            speaker: "Nyx",
            text: "Raiders hide above the north pass. Expect them to strike first.",
            onEnter: (game) => {
              game.flags.ambushWarned = true;
              game.log("Nyx warns you: the final ambush is partially revealed.");
            },
            options: [
              {
                text: "Then you're with us. [Persuasion DC 10]",
                check: { skill: "persuasion", stat: "cha", dc: 10 },
                success: "free_nyx",
                fail: "betray_nyx",
              },
              { text: "Thanks. Rowan can keep you.", next: "betray_nyx" },
            ],
          },
          insight_fail: {
            speaker: "Nyx",
            text: "Ask better questions. Or don't ask at all.",
            options: [{ text: "Let's decide your fate.", next: "intro" }],
          },
          betray_nyx: {
            speaker: "Elder Rowan",
            text: "Pragmatic. Here's your silver and a potion from our stores.",
            onEnter: (game) => {
              game.flags.rowanResolved = true;
              game.flags.nyxBetrayed = true;
              game.completeObjective("rowan");
              game.completeObjective("fate");
              game.inventory.potions += 1;
              const nyx = game.findNpc("nyx");
              if (nyx) {
                nyx.visible = false;
              }
              game.log("Nyx remains captive. You gain a potion, but raiders may have the upper hand.");
            },
            options: [{ text: "Take the road north.", next: "END" }],
          },
        },
      },
    };
  }

  bindEvents() {
    window.addEventListener("resize", () => this.resize());
    this.canvas.addEventListener("click", (event) => this.onCanvasClick(event));
    this.canvas.addEventListener("mousemove", (event) => this.onMouseMove(event));

    this.ui.attackBtn.addEventListener("click", () => {
      if (!this.isPlayerTurn()) {
        return;
      }
      this.combat.attackMode = !this.combat.attackMode;
      this.refreshCombatUi();
    });

    this.ui.endTurnBtn.addEventListener("click", () => {
      if (!this.isPlayerTurn()) {
        return;
      }
      this.log("You end your turn.");
      this.endCombatTurn();
    });

    this.ui.potionBtn.addEventListener("click", () => {
      if (!this.isPlayerTurn() || !this.combat.playerAction) {
        return;
      }
      if (this.inventory.potions <= 0) {
        this.log("No potions left.");
        return;
      }
      const heal = rollDice("2d4") + 2;
      this.inventory.potions -= 1;
      this.player.hp = clamp(this.player.hp + heal, 0, this.player.maxHp);
      this.combat.playerAction = false;
      this.log(`You drink a potion and recover ${heal} HP.`);
      this.renderStats();
      this.refreshCombatUi();
    });
  }

  resize() {
    const width = Math.max(320, Math.floor(this.canvas.clientWidth));
    const height = Math.max(240, Math.floor(this.canvas.clientHeight));
    this.canvas.width = width;
    this.canvas.height = height;

    const sceneWidth = Math.max(220, Math.floor(width / this.pixelScale));
    const sceneHeight = Math.max(160, Math.floor(height / this.pixelScale));
    this.sceneCanvas.width = sceneWidth;
    this.sceneCanvas.height = sceneHeight;

    const isMobile = window.matchMedia("(max-width: 980px)").matches;
    this.viewport.width = sceneWidth;
    this.viewport.height = sceneHeight;
    this.viewport.anchorX = Math.floor(sceneWidth * (isMobile ? 0.5 : 0.38));
    this.viewport.anchorY = Math.floor(sceneHeight * 0.56);

    this.ctx.imageSmoothingEnabled = false;
    this.sceneCtx.imageSmoothingEnabled = false;
    this.snapCameraToPlayer();
  }

  eventToScenePoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    const canvasX = ((event.clientX - rect.left) * this.canvas.width) / rect.width;
    const canvasY = ((event.clientY - rect.top) * this.canvas.height) / rect.height;
    const sceneX = Math.floor(canvasX / this.pixelScale);
    const sceneY = Math.floor(canvasY / this.pixelScale);
    return { sceneX, sceneY, canvasX, canvasY };
  }

  loop(ts) {
    const dt = (ts - this.lastTime) / 1000;
    this.lastTime = ts;
    this.update(dt);
    this.render();
    requestAnimationFrame((next) => this.loop(next));
  }

  update(dt) {
    this.updateCamera();

    if (!this.activeDialogue && !this.combat.active) {
      this.updateExplorationMovement(dt);
      this.checkExplorationTriggers();
    }

    if (this.pendingInteraction && !this.activeDialogue && !this.combat.active) {
      const npc = this.findNpc(this.pendingInteraction.id);
      if (!npc || !npc.visible) {
        this.pendingInteraction = null;
      } else if (this.playerPath.length === 0 && manhattan(this.player, npc) <= 1) {
        this.pendingInteraction = null;
        if (npc.dialogueKey) {
          this.startDialogue(npc);
        }
      }
    }
  }

  updateCamera() {
    const playerTile = this.world.tiles[this.player.y]?.[this.player.x];
    const playerHeight = playerTile ? playerTile.height : 0;
    const isoX = ((this.player.x - this.player.y) * TILE_W) / 2;
    const isoY = ((this.player.x + this.player.y) * TILE_H) / 2 - playerHeight * ELEVATION;
    const targetX = this.viewport.anchorX - isoX;
    const targetY = this.viewport.anchorY - isoY;
    this.camera.x += (targetX - this.camera.x) * 0.12;
    this.camera.y += (targetY - this.camera.y) * 0.12;
  }

  snapCameraToPlayer() {
    const playerTile = this.world.tiles[this.player.y]?.[this.player.x];
    const playerHeight = playerTile ? playerTile.height : 0;
    const isoX = ((this.player.x - this.player.y) * TILE_W) / 2;
    const isoY = ((this.player.x + this.player.y) * TILE_H) / 2 - playerHeight * ELEVATION;
    this.camera.x = this.viewport.anchorX - isoX;
    this.camera.y = this.viewport.anchorY - isoY;
  }

  updateExplorationMovement(dt) {
    if (this.playerPath.length === 0) {
      return;
    }

    this.moveCooldown -= dt;
    if (this.moveCooldown > 0) {
      return;
    }

    const next = this.playerPath.shift();
    if (!next) {
      return;
    }

    if (this.isWalkable(next.x, next.y, this.player.id)) {
      this.player.x = next.x;
      this.player.y = next.y;
    }

    this.moveCooldown = this.stepDelay;
    this.renderStats();
  }

  checkExplorationTriggers() {
    if (!this.objectiveDone("yard") && this.flags.gateOpen && this.player.y <= 6) {
      this.completeObjective("yard");
      this.log("You enter the inner yard. Elder Rowan awaits by the shrine.");
    }

    if (
      this.flags.rowanResolved
      && !this.flags.finalEncounterStarted
      && this.player.x >= 13
      && this.player.y <= 4
    ) {
      this.startFinalEncounter();
    }
  }

  onMouseMove(event) {
    const point = this.eventToScenePoint(event);
    this.mouse.x = point.sceneX;
    this.mouse.y = point.sceneY;
    this.updateTooltip(event.clientX, event.clientY);
  }

  updateTooltip(clientX, clientY) {
    const hovered = this.pickEntityAtScreen(this.mouse.x, this.mouse.y);
    if (!hovered || !hovered.visible || !hovered.alive) {
      this.ui.tooltip.classList.add("hidden");
      return;
    }

    this.ui.tooltip.textContent = hovered.name;
    this.ui.tooltip.style.left = `${clientX}px`;
    this.ui.tooltip.style.top = `${clientY}px`;
    this.ui.tooltip.classList.remove("hidden");
  }

  onCanvasClick(event) {
    if (this.activeDialogue) {
      return;
    }

    const point = this.eventToScenePoint(event);
    const mx = point.sceneX;
    const my = point.sceneY;

    if (this.combat.active) {
      this.handleCombatClick(mx, my);
      return;
    }

    const clickedEntity = this.pickEntityAtScreen(mx, my);
    if (clickedEntity && clickedEntity.kind === "npc" && clickedEntity.visible) {
      this.interactWithNpc(clickedEntity);
      return;
    }

    const tile = this.screenToTile(mx, my);
    if (!tile) {
      return;
    }

    const path = this.findPath({ x: this.player.x, y: this.player.y }, tile, this.player.id);
    if (!path) {
      this.log("No valid path.");
      return;
    }

    this.pendingInteraction = null;
    this.playerPath = path;
  }

  interactWithNpc(npc) {
    if (manhattan(this.player, npc) <= 1) {
      if (npc.dialogueKey) {
        this.startDialogue(npc);
      }
      return;
    }

    const target = this.findNearestAdjacentTile(npc);
    if (!target) {
      this.log(`${npc.name} is unreachable from here.`);
      return;
    }

    this.playerPath = target.path;
    this.pendingInteraction = npc;
  }

  findNearestAdjacentTile(actor) {
    let best = null;
    for (const [dx, dy] of DIRECTIONS) {
      const tx = actor.x + dx;
      const ty = actor.y + dy;
      if (!this.isWalkable(tx, ty, this.player.id)) {
        continue;
      }
      const path = this.findPath({ x: this.player.x, y: this.player.y }, { x: tx, y: ty }, this.player.id);
      if (!path) {
        continue;
      }
      if (!best || path.length < best.path.length) {
        best = { x: tx, y: ty, path };
      }
    }
    return best;
  }

  startDialogue(npc) {
    if (!npc.dialogueKey) {
      return;
    }

    const tree = this.dialogues[npc.dialogueKey];
    if (!tree) {
      return;
    }

    this.activeDialogue = {
      npc,
      tree,
      nodeId: tree.start,
      enteredNodes: new Set(),
    };
    this.playerPath = [];
    this.pendingInteraction = null;
    this.ui.dialoguePanel.classList.remove("hidden");
    this.renderDialogueNode();
  }

  renderDialogueNode() {
    const state = this.activeDialogue;
    if (!state) {
      return;
    }

    const node = state.tree.nodes[state.nodeId];
    if (!node) {
      this.closeDialogue();
      return;
    }

    if (node.onEnter && !state.enteredNodes.has(state.nodeId)) {
      node.onEnter(this, state.npc);
      state.enteredNodes.add(state.nodeId);
    }

    const speaker = node.speaker ?? state.npc.name;
    const text = typeof node.text === "function" ? node.text(this, state.npc) : node.text;
    const options = typeof node.options === "function" ? node.options(this, state.npc) : node.options;

    this.ui.dialogueSpeaker.textContent = speaker;
    this.ui.dialogueText.textContent = text;
    this.ui.dialogueRoll.textContent = "";
    this.ui.dialogueOptions.innerHTML = "";

    const safeOptions = options ?? [];

    safeOptions.forEach((option, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "dialogue-option";
      button.textContent = option.text;
      button.addEventListener("click", () => this.chooseDialogueOption(index));
      this.ui.dialogueOptions.appendChild(button);
    });

    if (safeOptions.length === 0) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "dialogue-option";
      button.textContent = "Continue";
      button.addEventListener("click", () => this.closeDialogue());
      this.ui.dialogueOptions.appendChild(button);
    }
  }

  chooseDialogueOption(index) {
    const state = this.activeDialogue;
    if (!state) {
      return;
    }

    const node = state.tree.nodes[state.nodeId];
    const options = typeof node.options === "function" ? node.options(this, state.npc) : node.options;
    const option = options?.[index];
    if (!option) {
      return;
    }

    let nextNode = option.next;

    if (option.check) {
      const mod = abilityMod(this.player.stats[option.check.stat] ?? 10);
      const skill = this.player.skills[option.check.skill] ?? 0;
      const raw = rollDie(20);
      const total = raw + mod + skill;
      const success = total >= option.check.dc;
      const resultLabel = success ? "Success" : "Failure";
      this.ui.dialogueRoll.textContent = `${resultLabel}: d20(${raw}) + mod(${mod}) + skill(${skill}) = ${total} vs DC ${option.check.dc}`;
      this.log(`Dialogue check ${resultLabel.toLowerCase()}: ${total} vs DC ${option.check.dc}.`);
      if (option.effect) {
        option.effect(this, success, state.npc);
      }
      nextNode = success ? option.success : option.fail;
    } else if (option.effect) {
      option.effect(this, true, state.npc);
    }

    if (!nextNode || nextNode === "END") {
      this.closeDialogue();
      return;
    }

    state.nodeId = nextNode;
    this.renderDialogueNode();
    this.renderStats();
    this.renderObjectives();
  }

  closeDialogue() {
    this.activeDialogue = null;
    this.ui.dialoguePanel.classList.add("hidden");
    this.ui.dialogueRoll.textContent = "";
    this.renderStats();
    this.renderObjectives();
  }

  beginGateSkirmish() {
    if (this.combat.active) {
      return;
    }

    const recruit = createActor({
      id: "gate-recruit",
      name: "Gate Recruit",
      x: 8,
      y: 9,
      color: "#c7946f",
      team: "enemies",
      kind: "enemy",
      hp: 14,
      ac: 12,
      attackBonus: 3,
      damage: "1d6",
      damageBonus: 1,
      speed: 2,
      stats: { str: 12, dex: 12, con: 12, int: 9, wis: 10, cha: 10 },
    });

    this.startCombat({
      id: "gate_skirmish",
      name: "Gate Skirmish",
      enemies: [recruit],
      allies: [],
      onWin: () => {
        this.flags.gateOpen = true;
        this.flags.miraResolved = true;
        this.flags.gateSkirmishWon = true;
        this.completeObjective("mira");
        this.log("You survive the duel. Mira opens the gate but stays cold.");
      },
    });
  }

  startFinalEncounter() {
    if (this.combat.active || this.flags.finalEncounterWon) {
      return;
    }

    this.flags.finalEncounterStarted = true;
    this.log("Raiders spring from the rocks: ambush!");

    const enemies = [
      createActor({
        id: "raider-1",
        name: "Raider Blade",
        x: 14,
        y: 2,
        color: "#a85f4f",
        team: "enemies",
        kind: "enemy",
        hp: 16,
        ac: 13,
        attackBonus: 4,
        damage: "1d6",
        damageBonus: 2,
        speed: 3,
        stats: { str: 12, dex: 14, con: 12, int: 9, wis: 10, cha: 10 },
      }),
      createActor({
        id: "raider-2",
        name: "Raider Archer",
        x: 15,
        y: 3,
        color: "#915245",
        team: "enemies",
        kind: "enemy",
        hp: 13,
        ac: 12,
        attackBonus: 4,
        damage: "1d6",
        damageBonus: 1,
        speed: 3,
        stats: { str: 10, dex: 15, con: 11, int: 10, wis: 11, cha: 9 },
      }),
    ];

    if (this.flags.nyxBetrayed || this.flags.miraHostile) {
      enemies.push(
        createActor({
          id: "raider-3",
          name: "Raider Bruiser",
          x: 13,
          y: 3,
          color: "#7f3b31",
          team: "enemies",
          kind: "enemy",
          hp: 20,
          ac: 12,
          attackBonus: 5,
          damage: "1d8",
          damageBonus: 3,
          speed: 2,
          stats: { str: 16, dex: 10, con: 14, int: 8, wis: 9, cha: 9 },
        }),
      );
    }

    if (this.flags.ambushWarned) {
      enemies.forEach((enemy) => {
        enemy.hp = Math.max(6, enemy.hp - 4);
        enemy.maxHp = enemy.hp;
      });
      this.log("Forewarned: raiders start wounded by your prepared strike.");
    }

    const allies = [];

    if (this.flags.miraAlly) {
      allies.push(
        createActor({
          id: "ally-mira",
          name: "Captain Mira",
          x: 12,
          y: 4,
          color: "#d7b28a",
          team: "heroes",
          kind: "ally",
          hp: 18,
          ac: 14,
          attackBonus: 4,
          damage: "1d6",
          damageBonus: 2,
          speed: 3,
          stats: { str: 13, dex: 13, con: 12, int: 11, wis: 12, cha: 12 },
        }),
      );
    }

    if (this.flags.nyxFreed) {
      allies.push(
        createActor({
          id: "ally-nyx",
          name: "Nyx",
          x: 12,
          y: 3,
          color: "#9ac1cc",
          team: "heroes",
          kind: "ally",
          hp: 16,
          ac: 13,
          attackBonus: 4,
          damage: "1d6",
          damageBonus: 2,
          speed: 3,
          stats: { str: 10, dex: 16, con: 12, int: 11, wis: 12, cha: 11 },
        }),
      );
      const nyxNpc = this.findNpc("nyx");
      if (nyxNpc) {
        nyxNpc.visible = false;
      }
    }

    this.startCombat({
      id: "final_ambush",
      name: "North Pass Ambush",
      enemies,
      allies,
      onWin: () => {
        this.flags.finalEncounterWon = true;
        this.completeObjective("ambush");
        this.log("Ambush broken. Tutorial complete: your choices shaped who stood beside you.");
      },
    });
  }

  startCombat(config) {
    this.closeDialogue();
    this.playerPath = [];

    this.combat.id = config.id ?? null;
    this.combat.active = true;
    this.combat.afterWin = config.onWin;
    this.combat.attackMode = false;

    const participants = [this.player, ...config.allies, ...config.enemies].filter((entity) => entity.alive && entity.visible !== false);
    this.combat.participants = participants;

    const turnOrder = participants
      .map((actor) => ({ actor, initiative: rollDie(20) + abilityMod(actor.stats.dex ?? 10) }))
      .sort((a, b) => b.initiative - a.initiative)
      .map((item) => item.actor);

    this.combat.turnOrder = turnOrder;
    this.combat.turnIndex = 0;
    this.log(`${config.name} begins. Initiative rolled.`);
    this.renderStats();
    this.nextCombatTurn();
  }

  isPlayerTurn() {
    return this.combat.active && this.combat.current && this.combat.current.id === this.player.id;
  }

  nextCombatTurn() {
    if (!this.combat.active) {
      return;
    }

    if (this.checkCombatEnd()) {
      return;
    }

    const maxIterations = this.combat.turnOrder.length + 2;
    let loops = 0;
    while (loops < maxIterations) {
      if (this.combat.turnIndex >= this.combat.turnOrder.length) {
        this.combat.turnIndex = 0;
      }

      const actor = this.combat.turnOrder[this.combat.turnIndex];
      this.combat.turnIndex += 1;
      loops += 1;

      if (!actor || !actor.alive) {
        continue;
      }

      this.combat.current = actor;
      this.combat.attackMode = false;

      if (actor.id === this.player.id) {
        this.combat.playerMoves = this.player.speed;
        this.combat.playerAction = true;
        this.log("Your turn.");
        this.refreshCombatUi();
      } else {
        this.refreshCombatUi();
        this.runAiTurn(actor);
      }
      return;
    }
  }

  runAiTurn(actor) {
    if (!this.combat.active || !actor.alive) {
      return;
    }

    const opponents = this.getOpponents(actor);
    if (opponents.length === 0) {
      this.endCombatTurn();
      return;
    }

    const target = opponents.sort((a, b) => manhattan(actor, a) - manhattan(actor, b))[0];
    if (!target) {
      this.endCombatTurn();
      return;
    }

    this.combat.aiHandle = window.setTimeout(() => {
      if (!actor.alive || !this.combat.active) {
        return;
      }

      let dist = manhattan(actor, target);

      if (dist > 1) {
        const path = this.findPath({ x: actor.x, y: actor.y }, { x: target.x, y: target.y }, actor.id, true, true);
        if (path && path.length > 0) {
          const maxSteps = actor.speed;
          let steps = 0;
          for (const step of path) {
            if (steps >= maxSteps) {
              break;
            }
            if (step.x === target.x && step.y === target.y) {
              break;
            }
            if (!this.isWalkable(step.x, step.y, actor.id, true)) {
              break;
            }
            actor.x = step.x;
            actor.y = step.y;
            steps += 1;
          }
        }
      }

      dist = manhattan(actor, target);
      if (dist <= 1 && target.alive) {
        this.performAttack(actor, target);
      } else {
        this.log(`${actor.name} repositions.`);
      }

      this.endCombatTurn();
    }, 480);
  }

  endCombatTurn() {
    if (!this.combat.active) {
      return;
    }

    this.combat.attackMode = false;
    this.refreshCombatUi();

    if (this.checkCombatEnd()) {
      return;
    }

    this.nextCombatTurn();
  }

  checkCombatEnd() {
    if (!this.combat.active) {
      return true;
    }

    const enemiesAlive = this.combat.participants.some((p) => p.alive && p.team === "enemies");
    const heroesAlive = this.combat.participants.some((p) => p.alive && p.team === "heroes");

    if (!heroesAlive || this.player.hp <= 0) {
      this.endCombat(false);
      return true;
    }

    if (!enemiesAlive) {
      this.endCombat(true);
      return true;
    }

    return false;
  }

  endCombat(victory) {
    if (this.combat.aiHandle) {
      window.clearTimeout(this.combat.aiHandle);
      this.combat.aiHandle = null;
    }

    this.combat.active = false;

    if (victory) {
      this.log("Combat won.");
      if (this.combat.afterWin) {
        this.combat.afterWin();
      }
    } else {
      this.log("You were defeated. Retreating to the gate with full strength.");
      this.player.hp = this.player.maxHp;
      this.player.x = 6;
      this.player.y = 10;
      if (this.combat.id === "final_ambush" && !this.flags.finalEncounterWon) {
        this.flags.finalEncounterStarted = false;
        this.log("The ambush remains active. Regroup and try again.");
      }
    }

    this.combat.id = null;
    this.combat.participants = [];
    this.combat.turnOrder = [];
    this.combat.current = null;
    this.combat.afterWin = null;
    this.combat.playerMoves = 0;
    this.combat.playerAction = false;

    this.refreshCombatUi();
    this.renderObjectives();
    this.renderStats();
  }

  handleCombatClick(mx, my) {
    if (!this.isPlayerTurn()) {
      return;
    }

    const clickedEntity = this.pickEntityAtScreen(mx, my, true);

    if (this.combat.attackMode && clickedEntity && clickedEntity.team === "enemies" && clickedEntity.alive) {
      if (!this.combat.playerAction) {
        this.log("No action left this turn.");
        return;
      }
      if (manhattan(this.player, clickedEntity) > 1) {
        this.log("Target is out of melee range.");
        return;
      }
      this.performAttack(this.player, clickedEntity);
      this.combat.playerAction = false;
      this.combat.attackMode = false;
      this.refreshCombatUi();
      return;
    }

    const tile = this.screenToTile(mx, my);
    if (!tile) {
      return;
    }

    if (this.combat.attackMode) {
      this.log("Attack mode is active. Click an adjacent enemy.");
      return;
    }

    if (this.combat.playerMoves <= 0) {
      this.log("No movement left.");
      return;
    }

    const path = this.findPath({ x: this.player.x, y: this.player.y }, tile, this.player.id, true);
    if (!path || path.length === 0) {
      this.log("Cannot move there.");
      return;
    }

    if (path.length > this.combat.playerMoves) {
      this.log(`Too far. ${this.combat.playerMoves} tile(s) of movement left.`);
      return;
    }

    const destination = path[path.length - 1];
    this.player.x = destination.x;
    this.player.y = destination.y;
    this.combat.playerMoves -= path.length;
    this.log(`You move ${path.length} tile(s).`);
    this.refreshCombatUi();
  }

  performAttack(attacker, target) {
    if (!attacker.alive || !target.alive) {
      return;
    }

    const raw = rollDie(20);
    const total = raw + attacker.attackBonus;
    const critical = raw === 20;
    const hit = critical || total >= target.ac;

    if (!hit) {
      this.log(`${attacker.name} misses ${target.name} (${total} vs AC ${target.ac}).`);
      return;
    }

    let damage = rollDice(attacker.damage) + attacker.damageBonus;
    if (critical) {
      damage += rollDice(attacker.damage);
    }

    target.hp = clamp(target.hp - damage, 0, target.maxHp);
    this.log(`${attacker.name} hits ${target.name} for ${damage} damage.`);

    if (target.hp <= 0) {
      target.alive = false;
      this.log(`${target.name} falls.`);
      if (target.id === this.player.id) {
        this.checkCombatEnd();
      }
    }

    this.renderStats();
  }

  getOpponents(actor) {
    if (actor.team === "heroes") {
      return this.combat.participants.filter((entity) => entity.alive && entity.team === "enemies");
    }
    return this.combat.participants.filter((entity) => entity.alive && entity.team === "heroes");
  }

  render() {
    const sceneCtx = this.sceneCtx;
    const sceneWidth = this.sceneCanvas.width;
    const sceneHeight = this.sceneCanvas.height;

    this.drawBackdrop(sceneCtx, sceneWidth, sceneHeight);
    this.drawTiles(sceneCtx);
    this.drawFeatures(sceneCtx);
    this.drawMovementHighlights(sceneCtx);
    this.drawActors(sceneCtx);

    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(this.sceneCanvas, 0, 0, this.canvas.width, this.canvas.height);
  }

  drawBackdrop(ctx, width, height) {
    const bands = [
      "#8fd4f0",
      "#7fc6e5",
      "#74bad8",
      "#6baec9",
      "#67a585",
      "#6f9e79",
    ];
    const bandHeight = Math.ceil(height / bands.length);
    bands.forEach((color, index) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, index * bandHeight, width, bandHeight + 1);
    });

    ctx.fillStyle = "#6d9b78";
    ctx.beginPath();
    ctx.moveTo(0, Math.floor(height * 0.56));
    ctx.lineTo(Math.floor(width * 0.12), Math.floor(height * 0.47));
    ctx.lineTo(Math.floor(width * 0.24), Math.floor(height * 0.56));
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(Math.floor(width * 0.15), Math.floor(height * 0.56));
    ctx.lineTo(Math.floor(width * 0.3), Math.floor(height * 0.42));
    ctx.lineTo(Math.floor(width * 0.45), Math.floor(height * 0.56));
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(Math.floor(width * 0.4), Math.floor(height * 0.56));
    ctx.lineTo(Math.floor(width * 0.56), Math.floor(height * 0.45));
    ctx.lineTo(Math.floor(width * 0.72), Math.floor(height * 0.56));
    ctx.closePath();
    ctx.fill();
  }

  drawDiamond(ctx, x, y, fill, stroke = null) {
    const halfW = TILE_W / 2;
    const halfH = TILE_H / 2;
    ctx.beginPath();
    ctx.moveTo(x, y - halfH);
    ctx.lineTo(x + halfW, y);
    ctx.lineTo(x, y + halfH);
    ctx.lineTo(x - halfW, y);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  drawTerrainSpeckle(ctx, x, y, terrain, seed) {
    const baseY = y - 3;
    if (terrain === "grass") {
      ctx.fillStyle = seed % 2 === 0 ? "#93d96c" : "#6ea947";
      ctx.fillRect(x - 6 + (seed % 3), baseY - (seed % 2), 1, 1);
      ctx.fillRect(x + 4 - (seed % 2), baseY + 2, 1, 1);
    } else if (terrain === "dirt") {
      ctx.fillStyle = seed % 2 === 0 ? "#d0aa66" : "#9f793f";
      ctx.fillRect(x - 5, baseY + 1, 1, 1);
      ctx.fillRect(x + 3, baseY - 1, 1, 1);
    } else if (terrain === "stone") {
      ctx.fillStyle = seed % 2 === 0 ? "#bdc2bf" : "#7f8583";
      ctx.fillRect(x - 4, baseY, 1, 1);
      ctx.fillRect(x + 5, baseY + 1, 1, 1);
    } else if (terrain === "water") {
      ctx.fillStyle = seed % 2 === 0 ? "#83d5fb" : "#3d8fbe";
      ctx.fillRect(x - 6, baseY + 1, 2, 1);
      ctx.fillRect(x + 4, baseY - 1, 2, 1);
    }
  }

  drawTiles(ctx) {
    for (let y = 0; y < MAP_H; y += 1) {
      for (let x = 0; x < MAP_W; x += 1) {
        const tile = this.world.tiles[y][x];
        const colors = TERRAIN[tile.terrain] ?? TERRAIN.grass;
        const pos = this.tileToScreen(x, y, tile.height);
        this.drawDiamond(ctx, pos.x, pos.y, colors.top, "#37512f");
        this.drawTerrainSpeckle(ctx, pos.x, pos.y, tile.terrain, x * 31 + y * 17);

        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y + TILE_H / 2);
        ctx.lineTo(pos.x + TILE_W / 2, pos.y);
        ctx.lineTo(pos.x + TILE_W / 2, pos.y + ELEVATION);
        ctx.lineTo(pos.x, pos.y + TILE_H / 2 + ELEVATION);
        ctx.closePath();
        ctx.fillStyle = colors.edge;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(pos.x, pos.y + TILE_H / 2);
        ctx.lineTo(pos.x - TILE_W / 2, pos.y);
        ctx.lineTo(pos.x - TILE_W / 2, pos.y + ELEVATION);
        ctx.lineTo(pos.x, pos.y + TILE_H / 2 + ELEVATION);
        ctx.closePath();
        ctx.fillStyle = "#435f2f";
        ctx.fill();
      }
    }
  }

  drawFeatures(ctx) {
    const drawBlock = (x, y, color, height = 11, width = 10) => {
      const pos = this.tileToScreen(x, y, this.world.tiles[y][x].height);
      ctx.fillStyle = color;
      ctx.fillRect(pos.x - width / 2, pos.y - 14 - height, width, height);
      ctx.strokeStyle = "#2a2318";
      ctx.strokeRect(pos.x - width / 2, pos.y - 14 - height, width, height);
    };

    for (const wallKey of this.world.wallTiles) {
      const [xStr, yStr] = wallKey.split(",");
      drawBlock(Number(xStr), Number(yStr), "#919593", 12, 11);
    }

    if (!this.flags.gateOpen) {
      this.world.gateTiles.forEach((gate) => {
        drawBlock(gate.x, gate.y, "#7e5a34", 13, 11);
      });
    }

    for (const treeKey of this.world.treeTiles) {
      const [xStr, yStr] = treeKey.split(",");
      const x = Number(xStr);
      const y = Number(yStr);
      const pos = this.tileToScreen(x, y, this.world.tiles[y][x].height);
      ctx.fillStyle = "#5a3b1f";
      ctx.fillRect(pos.x - 1, pos.y - 19, 3, 8);
      ctx.fillStyle = "#356939";
      ctx.fillRect(pos.x - 6, pos.y - 26, 12, 6);
      ctx.fillRect(pos.x - 5, pos.y - 32, 10, 5);
      ctx.fillStyle = "#4c8b50";
      ctx.fillRect(pos.x - 4, pos.y - 29, 8, 2);
    }

    for (const rubbleKey of this.world.rubbleTiles) {
      const [xStr, yStr] = rubbleKey.split(",");
      drawBlock(Number(xStr), Number(yStr), "#9b6f4e", 6, 8);
    }

    for (const flowerKey of this.world.flowerTiles) {
      const [xStr, yStr] = flowerKey.split(",");
      const x = Number(xStr);
      const y = Number(yStr);
      const pos = this.tileToScreen(x, y, this.world.tiles[y][x].height);
      ctx.fillStyle = (x + y) % 2 === 0 ? "#f9e06c" : "#f7b4cb";
      ctx.fillRect(pos.x - 4, pos.y - 4, 1, 1);
      ctx.fillRect(pos.x + 3, pos.y - 2, 1, 1);
      ctx.fillStyle = "#4f9a4b";
      ctx.fillRect(pos.x - 4, pos.y - 3, 1, 2);
      ctx.fillRect(pos.x + 3, pos.y - 1, 1, 2);
    }

    if (!this.flags.nyxFreed && !this.flags.nyxBetrayed) {
      drawBlock(this.world.cageDoor.x, this.world.cageDoor.y, "#7f6342", 10, 8);
    }

    const shrinePos = this.tileToScreen(10, 4, this.world.tiles[4][10].height);
    ctx.fillStyle = "#ddd3b8";
    ctx.fillRect(shrinePos.x - 6, shrinePos.y - 22, 12, 8);
    ctx.fillStyle = "#b8ae95";
    ctx.fillRect(shrinePos.x - 4, shrinePos.y - 25, 8, 3);

    const firePos = this.tileToScreen(9, 5, this.world.tiles[5][9].height);
    ctx.fillStyle = "#f8c44f";
    ctx.fillRect(firePos.x - 2, firePos.y - 6, 4, 3);
    ctx.fillStyle = "#f0783a";
    ctx.fillRect(firePos.x - 1, firePos.y - 8, 2, 2);
  }

  drawMovementHighlights(ctx) {
    if (!this.combat.active || !this.isPlayerTurn()) {
      return;
    }

    ctx.fillStyle = "rgba(79, 190, 235, 0.35)";
    const maxDist = this.combat.playerMoves;
    if (maxDist <= 0) {
      return;
    }

    for (let y = 0; y < MAP_H; y += 1) {
      for (let x = 0; x < MAP_W; x += 1) {
        if (!this.isWalkable(x, y, this.player.id, true)) {
          continue;
        }
        const path = this.findPath({ x: this.player.x, y: this.player.y }, { x, y }, this.player.id, true);
        if (!path || path.length === 0 || path.length > maxDist) {
          continue;
        }

        const pos = this.tileToScreen(x, y, this.world.tiles[y][x].height);
        this.drawDiamond(ctx, pos.x, pos.y, "rgba(79, 190, 235, 0.35)");
      }
    }
  }

  drawActorSprite(ctx, actor, x, y) {
    const isEnemy = actor.team === "enemies";
    const isPlayer = actor.id === this.player.id;
    const bodyColor = isEnemy ? "#b5574d" : actor.team === "heroes" ? "#5f78c4" : "#b78f5e";
    const accentColor = isEnemy ? "#6f2b2d" : isPlayer ? "#e6e0c9" : "#d4c7a4";

    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.fillRect(x - 5, y - 2, 10, 2);

    ctx.fillStyle = bodyColor;
    ctx.fillRect(x - 4, y - 12, 8, 7);
    ctx.fillStyle = accentColor;
    ctx.fillRect(x - 3, y - 16, 6, 4);
    ctx.fillStyle = "#2b1f17";
    ctx.fillRect(x - 3, y - 10, 2, 2);
    ctx.fillRect(x + 1, y - 10, 2, 2);

    if (actor.kind === "ally" || actor.kind === "enemy") {
      ctx.fillStyle = isEnemy ? "#f1a37e" : "#9fd9ff";
      ctx.fillRect(x + 4, y - 10, 2, 2);
    }
  }

  drawActors(ctx) {
    const actors = this.getVisibleActors().filter((entity) => entity.alive && entity.visible !== false);
    actors.sort((a, b) => (a.x + a.y) - (b.x + b.y));

    actors.forEach((actor) => {
      const tile = this.world.tiles[actor.y]?.[actor.x];
      if (!tile) {
        return;
      }
      const pos = this.tileToScreen(actor.x, actor.y, tile.height);
      const bodyY = pos.y - 2;
      this.drawActorSprite(ctx, actor, pos.x, bodyY);

      ctx.fillStyle = "#0c110f";
      ctx.font = "5px 'Courier New', monospace";
      ctx.textAlign = "center";
      ctx.fillText(actor.name, pos.x, bodyY - 18);

      const hpWidth = 12;
      const hpHeight = 2;
      const hpRatio = actor.maxHp > 0 ? actor.hp / actor.maxHp : 0;
      ctx.fillStyle = "#0c110f";
      ctx.fillRect(pos.x - hpWidth / 2, bodyY - 14, hpWidth, hpHeight);
      ctx.fillStyle = hpRatio > 0.4 ? "#65c95c" : "#d1554e";
      ctx.fillRect(pos.x - hpWidth / 2, bodyY - 14, Math.max(1, Math.floor(hpWidth * hpRatio)), hpHeight);
    });
  }

  getVisibleActors() {
    const base = [this.player, ...this.npcs];
    if (!this.combat.active) {
      return base;
    }

    const combatOnly = this.combat.participants.filter(
      (entity) => entity.id !== "player" && !this.npcs.some((npc) => npc.id === entity.id),
    );
    return [...base, ...combatOnly];
  }

  tileToScreen(x, y, height = 0) {
    const isoX = ((x - y) * TILE_W) / 2;
    const isoY = ((x + y) * TILE_H) / 2 - height * ELEVATION;
    return {
      x: Math.round(isoX + this.camera.x),
      y: Math.round(isoY + this.camera.y),
    };
  }

  screenToTile(mx, my) {
    const relX = mx - this.camera.x;
    const relY = my - this.camera.y;

    const approxX = (relX / (TILE_W / 2) + relY / (TILE_H / 2)) / 2;
    const approxY = (relY / (TILE_H / 2) - relX / (TILE_W / 2)) / 2;

    const ix = Math.round(approxX);
    const iy = Math.round(approxY);

    let best = null;
    let bestDist = Number.POSITIVE_INFINITY;

    for (let y = iy - 2; y <= iy + 2; y += 1) {
      for (let x = ix - 2; x <= ix + 2; x += 1) {
        if (!this.inBounds(x, y)) {
          continue;
        }
        const pos = this.tileToScreen(x, y, this.world.tiles[y][x].height);
        const dx = Math.abs(mx - pos.x) / (TILE_W / 2);
        const dy = Math.abs(my - pos.y) / (TILE_H / 2);
        if (dx + dy <= 1) {
          const dist = Math.hypot(mx - pos.x, my - pos.y);
          if (dist < bestDist) {
            bestDist = dist;
            best = { x, y };
          }
        }
      }
    }

    return best;
  }

  pickEntityAtScreen(mx, my, combatOnly = false) {
    const actors = combatOnly ? this.combat.participants : this.getVisibleActors();
    let picked = null;
    let pickedDepth = -Infinity;

    actors.forEach((actor) => {
      if (!actor.visible || !actor.alive) {
        return;
      }
      const tile = this.world.tiles[actor.y]?.[actor.x];
      if (!tile) {
        return;
      }
      const pos = this.tileToScreen(actor.x, actor.y, tile.height);
      const cx = pos.x;
      const cy = pos.y - 2;
      const hit = Math.hypot(mx - cx, my - cy) <= 7;
      if (!hit) {
        return;
      }
      const depth = actor.x + actor.y;
      if (depth > pickedDepth) {
        picked = actor;
        pickedDepth = depth;
      }
    });

    return picked;
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
  }

  tileBlocksMovement(x, y) {
    if (!this.inBounds(x, y)) {
      return true;
    }

    const tile = this.world.tiles[y][x];
    const terrainData = TERRAIN[tile.terrain] ?? TERRAIN.grass;
    if (!terrainData.walkable) {
      return true;
    }

    if (this.world.wallTiles.has(keyOf(x, y))) {
      return true;
    }
    if (this.world.treeTiles.has(keyOf(x, y))) {
      return true;
    }
    if (this.world.rubbleTiles.has(keyOf(x, y))) {
      return true;
    }

    if (!this.flags.gateOpen && this.world.gateTiles.some((tilePos) => tilePos.x === x && tilePos.y === y)) {
      return true;
    }

    if (!this.flags.nyxFreed && !this.flags.nyxBetrayed && this.world.cageDoor.x === x && this.world.cageDoor.y === y) {
      return true;
    }

    return false;
  }

  isWalkable(x, y, ignoreId = null, combatMode = false) {
    if (this.tileBlocksMovement(x, y)) {
      return false;
    }

    const occupiedBy = this.getVisibleActors().find(
      (entity) => entity.alive
        && entity.visible
        && entity.id !== ignoreId
        && entity.x === x
        && entity.y === y
        && (!combatMode || this.combat.participants.some((p) => p.id === entity.id)),
    );

    if (occupiedBy) {
      return false;
    }

    return true;
  }

  findPath(start, goal, ignoreId = null, combatMode = false, allowGoalOccupied = false) {
    if (!this.inBounds(goal.x, goal.y)) {
      return null;
    }

    if (start.x === goal.x && start.y === goal.y) {
      return [];
    }

    const queue = [start];
    const cameFrom = new Map();
    cameFrom.set(keyOf(start.x, start.y), null);

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) {
        break;
      }

      if (current.x === goal.x && current.y === goal.y) {
        break;
      }

      for (const [dx, dy] of DIRECTIONS) {
        const nx = current.x + dx;
        const ny = current.y + dy;
        if (!this.inBounds(nx, ny)) {
          continue;
        }

        const key = keyOf(nx, ny);
        if (cameFrom.has(key)) {
          continue;
        }

        const isGoal = nx === goal.x && ny === goal.y;
        const passable = isGoal
          ? (
            allowGoalOccupied
              ? !this.tileBlocksMovement(nx, ny)
              : this.isWalkable(nx, ny, ignoreId, combatMode)
          )
          : this.isWalkable(nx, ny, ignoreId, combatMode);
        if (!passable) {
          continue;
        }

        cameFrom.set(key, current);
        queue.push({ x: nx, y: ny });
      }
    }

    const goalKey = keyOf(goal.x, goal.y);
    if (!cameFrom.has(goalKey)) {
      return null;
    }

    const path = [];
    let current = goal;
    while (current) {
      path.push(current);
      current = cameFrom.get(keyOf(current.x, current.y));
    }

    path.reverse();
    path.shift();
    return path;
  }

  findNpc(id) {
    return this.npcs.find((npc) => npc.id === id);
  }

  completeObjective(id) {
    const objective = this.objectives.find((entry) => entry.id === id);
    if (!objective || objective.done) {
      return;
    }
    objective.done = true;
    this.renderObjectives();
  }

  objectiveDone(id) {
    const objective = this.objectives.find((entry) => entry.id === id);
    return Boolean(objective?.done);
  }

  renderObjectives() {
    this.ui.objectives.innerHTML = "";
    this.objectives.forEach((objective) => {
      const li = document.createElement("li");
      li.textContent = objective.text;
      if (objective.done) {
        li.classList.add("complete");
      }
      this.ui.objectives.appendChild(li);
    });
  }

  renderStats() {
    const currentTurn = this.combat.current ? this.combat.current.name : "Exploration";
    this.ui.stats.innerHTML = "";

    const rows = [
      ["HP", `${this.player.hp}/${this.player.maxHp}`],
      ["AC", `${this.player.ac}`],
      ["Potions", `${this.inventory.potions}`],
      ["Gate", this.flags.gateOpen ? "Open" : "Closed"],
      ["Nyx", this.flags.nyxFreed ? "Freed" : this.flags.nyxBetrayed ? "Sold" : "Undecided"],
      ["Turn", currentTurn],
    ];

    rows.forEach(([label, value]) => {
      const row = document.createElement("div");
      row.className = "stat-row";
      const left = document.createElement("span");
      const right = document.createElement("span");
      left.textContent = label;
      right.textContent = value;
      row.append(left, right);
      this.ui.stats.appendChild(row);
    });

    this.refreshCombatUi();
  }

  refreshCombatUi() {
    if (!this.combat.active) {
      this.ui.combatControls.classList.add("hidden");
      this.ui.turnBanner.textContent = "";
      return;
    }

    this.ui.combatControls.classList.remove("hidden");

    if (this.isPlayerTurn()) {
      this.ui.turnBanner.textContent = `Your turn - Move: ${this.combat.playerMoves}, Action: ${this.combat.playerAction ? "Ready" : "Spent"}`;
      this.ui.attackBtn.disabled = !this.combat.playerAction;
      this.ui.potionBtn.disabled = !this.combat.playerAction || this.inventory.potions <= 0;
      this.ui.endTurnBtn.disabled = false;
      this.ui.attackBtn.textContent = this.combat.attackMode ? "Cancel Attack" : "Attack";
    } else {
      this.ui.turnBanner.textContent = `${this.combat.current?.name ?? "Enemy"} is acting...`;
      this.ui.attackBtn.disabled = true;
      this.ui.potionBtn.disabled = true;
      this.ui.endTurnBtn.disabled = true;
      this.ui.attackBtn.textContent = "Attack";
    }
  }

  log(text) {
    this.logEntries.unshift(text);
    if (this.logEntries.length > 24) {
      this.logEntries.length = 24;
    }

    this.ui.log.innerHTML = "";
    this.logEntries.forEach((entry) => {
      const div = document.createElement("div");
      div.className = "log-entry";
      div.textContent = entry;
      this.ui.log.appendChild(div);
    });
  }
}

const canvas = document.getElementById("game-canvas");
if (!canvas) {
  throw new Error("Missing canvas element.");
}

new Game(canvas);
