// M42 loads-and-remains helpers for the perf scripts (kept out of lib.mjs, which is at its file cap).

/**
 * MB of the M42 textures in the texture manager: the load strip (load_*, its normal map included),
 * counted like buildingTally. Corpses add no texture of their own (they show the unit sheets).
 */
export async function carryTally(page) {
  return page.evaluate(() => {
    let bytes = 0;
    for (const key of window.__game.textures.getTextureKeys()) {
      if (!key.startsWith('load_')) continue;
      const t = window.__game.textures.get(key);
      for (const s of [...t.source, ...(t.dataSource ?? [])]) bytes += (s.width || 0) * (s.height || 0) * 4;
    }
    return { loadMB: Math.round((bytes / 1048576) * 1000) / 1000 };
  });
}

/**
 * M42 worst case: the camera on the human's town centre (zoom 1); 10 swordsmen for the human and 10 for the
 * first AI on passable, visible tiles about 5 tiles apart, each ordered to attack one of the other side
 * (attackIntent), so about a dozen corpses lie by the time sampling starts; plus 6 villagers for the human
 * with loads (2 wood, 2 gold, 2 food; half and nearly full, 0.9, so none walks off to deposit). A page-side 3 s interval (window.__carryTimer) walks the
 * villagers between two tiles about 8 apart (their load refilled, so a drop-off does not empty it) and sends
 * every idle living swordsman at the nearest living enemy one. It changes the match. Returns __remains('stats').
 */
export async function bringBattle(page) {
  const placed = await page.evaluate(async () => {
    const { createUnit } = await import('/src/ecs/archetypes/createUnit.ts');
    const { isSea } = await import('/src/map/TerrainTypes.ts');
    const sc = window.__game.scene.getScene('GameScene');
    const map = sc.mapData;
    const fog = sc.runner.fogData;
    const all = sc.players.all();
    const human = all.find((p) => p.isHuman)?.id ?? 1;
    const ai = all.find((p) => !p.isHuman)?.id ?? 2;
    const home = sc.world.entities.find((e) => e.building?.type === 'town_center' && e.owner?.playerId === human);
    if (!home) return null;
    const cx = home.position.tx + 1;
    const cy = home.position.ty + 1;
    const cam = sc.cameras.main;
    cam.setZoom(1);
    cam.centerOn((cx - cy) * 32, (cx + cy) * 16);
    const ok = (x, y) => x >= 0 && y >= 0 && x < map.width && y < map.height && fog.isVisible(x, y) && map.isPassable(x, y) && !isSea(map.getTile(x, y));
    const taken = new Set();
    const find = (near) => {
      for (let r = 0; r < 30; r++)
        for (let dy = -r; dy <= r; dy++)
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const x = near.tx + dx;
            const y = near.ty + dy;
            if (taken.has(`${x},${y}`) || !ok(x, y)) continue;
            taken.add(`${x},${y}`);
            return { tx: x, ty: y };
          }
      return null;
    };
    const side = (playerId, near) => {
      const out = [];
      for (let i = 0; i < 10; i++) {
        const t = find(near);
        if (t) out.push(createUnit(sc.world, { type: 'swordsman', tile: t, playerId }));
      }
      return out;
    };
    const ours = side(human, { tx: cx - 2, ty: cy + 4 });
    const theirs = side(ai, { tx: cx + 3, ty: cy + 4 });
    const alive = (e) => e.health?.current > 0 && !e.dying;
    const attack = (e, target) => {
      if (e.attackIntent) sc.world.removeComponent(e, 'attackIntent');
      sc.world.addComponent(e, 'attackIntent', { targetId: target.id });
    };
    ours.forEach((e, i) => theirs[i] && attack(e, theirs[i]));
    theirs.forEach((e, i) => ours[i] && attack(e, ours[i]));
    // "Full" is 0.9, not 1: a full villager walks off to deposit (GatheringSystem.handleFull).
    const loads = [['wood', 0.5], ['wood', 0.9], ['gold', 0.5], ['gold', 0.9], ['food', 0.5], ['food', 0.9]];
    const carriers = [];
    for (const [type, share] of loads) {
      const a = find({ tx: cx - 3, ty: cy - 3 });
      if (!a) continue;
      const e = createUnit(sc.world, { type: 'villager', tile: a, playerId: human });
      let b = null;
      for (const [dx, dy] of [[8, 0], [0, 8], [-8, 0], [0, -8], [6, 6], [-6, -6], [6, -6], [-6, 6], [4, 0], [0, 4]])
        if (ok(a.tx + dx, a.ty + dy)) {
          b = { tx: a.tx + dx, ty: a.ty + dy };
          break;
        }
      carriers.push({ e, a, b, type, share });
    }
    const fill = (c) => {
      const g = c.e.gatherer;
      if (!g) return;
      g.carryingType = c.type;
      g.carrying = Math.max(1, Math.round(g.capacity * c.share));
      g.targetNodeId = undefined;
    };
    carriers.forEach(fill);
    let flip = false;
    const walk = () => {
      flip = !flip;
      for (const c of carriers) {
        if (!alive(c.e)) continue;
        fill(c);
        const to = flip ? c.b : c.a;
        if (!to) continue;
        if (c.e.moveIntent) sc.world.removeComponent(c.e, 'moveIntent');
        sc.world.addComponent(c.e, 'moveIntent', { target: to });
      }
      for (const [mine, foes] of [[ours, theirs], [theirs, ours]])
        for (const e of mine) {
          if (!alive(e) || e.attackIntent) continue;
          let best = null;
          let bd = Infinity;
          for (const f of foes) {
            if (!alive(f)) continue;
            const d = Math.hypot(f.position.tx - e.position.tx, f.position.ty - e.position.ty);
            if (d < bd) {
              bd = d;
              best = f;
            }
          }
          if (best) attack(e, best);
        }
    };
    walk();
    window.__carryTimer = setInterval(walk, 3000);
    return { human, ai, ours: ours.length, theirs: theirs.length, carriers: carriers.length };
  });
  console.log(`battle: ${JSON.stringify(placed)}`);
  return page.evaluate(() => window.__remains?.('stats') ?? null);
}

/** Stops the interval of bringBattle. */
export async function stopBattle(page) {
  await page.evaluate(() => clearInterval(window.__carryTimer));
}
