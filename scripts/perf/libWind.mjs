// M40 wind helpers for the perf scripts (kept out of lib.mjs, which is at its file cap).

/** MB of the wind textures (wind_*: the leaf sheet, normal maps included) in the texture manager. */
export async function windTally(page) {
  return page.evaluate(() => {
    let bytes = 0;
    for (const key of window.__game.textures.getTextureKeys()) {
      if (!key.startsWith('wind_')) continue;
      const t = window.__game.textures.get(key);
      for (const s of [...t.source, ...(t.dataSource ?? [])]) bytes += (s.width || 0) * (s.height || 0) * 4;
    }
    return Math.round((bytes / 1048576) * 1000) / 1000;
  });
}

/**
 * M40 worst case for the sway and the falling leaves: looks at the densest group of deciduous
 * trees near the human's town (zoom 1) with the fog lifted (fogData.isVisible true, fog layer hidden, forest
 * `hidden` off: leaves only fall from trees in sight) and two swordsmen beside it. Returns the group's tree count and the camera tile, or null without trees.
 * It changes the match, like bringTracks.
 */
export async function bringForest(page) {
  const found = await page.evaluate(async () => {
    const { createUnit } = await import('/src/ecs/archetypes/createUnit.ts');
    const { TERRAIN } = await import('/src/map/TerrainTypes.ts');
    const sc = window.__game.scene.getScene('GameScene');
    const map = sc.mapData;
    // At game minute 1 the human has explored hardly any forest: show the whole map (as the human would after
    // exploring), the same in every run of a pair, so the trees are in sight and the leaves can fall.
    sc.runner.fogData.isVisible = () => true;
    if (sc.tileMap.fog?.container) sc.tileMap.fog.container.setVisible(false);
    if (sc.tileMap.forest) sc.tileMap.forest.hidden = () => false;
    const human = sc.players.all().find((p) => p.isHuman)?.id ?? 1;
    const home = sc.world.entities.find((e) => e.building?.type === 'town_center' && e.owner?.playerId === human);
    const trees = [];
    if (sc.tileMap.forEachLeafTree) sc.tileMap.forEachLeafTree({ x: -1e6, y: -1e6, right: 1e6, bottom: 1e6 }, 0, (x, _cy, _cw, tx, ty) => trees.push({ x, tx, ty }));
    // Before M40 (the old commit in a comparison run) there is no leaf-tree query: use the forest terrain tiles.
    else for (let ty = 0; ty < map.height; ty++) for (let tx = 0; tx < map.width; tx++) if (map.getTile(tx, ty) === TERRAIN.forest) trees.push({ x: 0, tx, ty });
    if (!trees.length) return null;
    // Densest 12-tile neighbourhood among trees within 30 tiles of home.
    const near = home ? trees.filter((t) => Math.hypot(t.tx - home.position.tx, t.ty - home.position.ty) < 30) : trees;
    const pool = near.length ? near : trees;
    let best = null;
    for (const t of pool) {
      let n = 0;
      for (const u of pool) if (Math.abs(u.tx - t.tx) + Math.abs(u.ty - t.ty) < 12) n++;
      if (!best || n > best.n) best = { ...t, n };
    }
    let placed = 0;
    for (let r = 1; r < 12 && placed < 2; r++)
      for (let dy = -r; dy <= r && placed < 2; dy++)
        for (let dx = -r; dx <= r && placed < 2; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = best.tx + dx;
          const y = best.ty + dy;
          if (x < 0 || y < 0 || x >= map.width || y >= map.height || !map.isPassable(x, y)) continue;
          createUnit(sc.world, { type: 'swordsman', tile: { tx: x, ty: y }, playerId: human });
          placed++;
        }
    const cam = sc.cameras.main;
    cam.setZoom(1);
    cam.centerOn((best.tx - best.ty) * 32, (best.tx + best.ty) * 16);
    return { trees: best.n, tx: best.tx, ty: best.ty, spawned: placed };
  });
  console.log(found ? `forest: ${found.trees} leaf trees around ${found.tx},${found.ty}, ${found.spawned} watchers` : 'forest: no leaf trees explored');
  return found;
}
