// M41 building-life helpers for the perf scripts (kept out of lib.mjs, which is at its file cap).

/**
 * MB of the M41 textures in the texture manager: the scaffold overlays (scaffold~*, no normal map) and
 * the flag cloth strip (flag_*, its normal map included), counted like windTally.
 */
export async function buildingTally(page) {
  return page.evaluate(() => {
    let scaffold = 0;
    let scaffoldCount = 0;
    let flag = 0;
    for (const key of window.__game.textures.getTextureKeys()) {
      const isScaffold = key.startsWith('scaffold~');
      if (!isScaffold && !key.startsWith('flag_')) continue;
      const t = window.__game.textures.get(key);
      let bytes = 0;
      for (const s of [...t.source, ...(t.dataSource ?? [])]) bytes += (s.width || 0) * (s.height || 0) * 4;
      if (isScaffold) {
        scaffold += bytes;
        scaffoldCount++;
      } else flag += bytes;
    }
    const mb = (b) => Math.round((b / 1048576) * 1000) / 1000;
    return { scaffoldMB: mb(scaffold), scaffoldCount, flagMB: mb(flag) };
  });
}

/**
 * M41 worst case for the scaffolding: the camera on the human's town centre (zoom 1) and six foundations
 * for the human around it (2 barracks, 2 houses, a lumber camp, a mining camp; createBuilding with
 * underConstruction), each with two new villagers ordered to build, the way bringTracks creates units.
 * It changes the match. Returns the number of foundations placed.
 */
export async function bringConstruction(page) {
  const placed = await page.evaluate(async () => {
    const { createBuilding, BUILDING_SPECS } = await import('/src/ecs/archetypes/building.ts');
    const { createUnit } = await import('/src/ecs/archetypes/createUnit.ts');
    const { canPlaceAt } = await import('/src/ai/decisions/placement.ts');
    const sc = window.__game.scene.getScene('GameScene');
    const map = sc.mapData;
    const human = sc.players.all().find((p) => p.isHuman)?.id ?? 1;
    const home = sc.world.entities.find((e) => e.building?.type === 'town_center' && e.owner?.playerId === human);
    if (!home) return 0;
    const cx = home.position.tx + 1;
    const cy = home.position.ty + 1;
    const cam = sc.cameras.main;
    cam.setZoom(1);
    cam.centerOn((cx - cy) * 32, (cx + cy) * 16);
    const free = (tx, ty) => tx >= 0 && ty >= 0 && tx < map.width && ty < map.height && map.isPassable(tx, ty);
    let count = 0;
    for (const type of ['barracks', 'barracks', 'house', 'house', 'lumber_camp', 'mining_camp']) {
      const spec = BUILDING_SPECS[type];
      let origin = null;
      for (let r = 3; r < 14 && !origin; r++)
        for (let dy = -r; dy <= r && !origin; dy++)
          for (let dx = -r; dx <= r && !origin; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
            const o = { tx: cx + dx, ty: cy + dy };
            if (canPlaceAt(map, o, spec.width, spec.height, { clearance: 1 })) origin = o;
          }
      if (!origin) continue;
      const site = createBuilding(sc.world, { type, origin, playerId: human, mapData: map, underConstruction: true });
      count++;
      let builders = 0;
      for (let r = 1; r < 6 && builders < 2; r++)
        for (let dy = -r; dy <= r + spec.height && builders < 2; dy++)
          for (let dx = -r; dx <= r + spec.width && builders < 2; dx++) {
            const tx = origin.tx + dx;
            const ty = origin.ty + dy;
            if (!free(tx, ty)) continue;
            const v = createUnit(sc.world, { type: 'villager', tile: { tx, ty }, playerId: human });
            sc.world.addComponent(v, 'buildCommand', { targetId: site.id });
            builders++;
          }
    }
    return count;
  });
  console.log(`construction: ${placed} foundations with builders around the human's town centre`);
  return placed;
}
