'use strict';
// Bloodborne 1.09 PARAM layout. Width in bits, optionally multiplied by the number of fields.
// Derived from the 1.09 PARAMDEFs in Bloodborne Mod Merger (Nexus 748), checked against all 65 game tables.
const definitions = {
  ACTIONBUTTON_PARAM_ST: '8 24 32*8 8 24 32 8 24 32*5 8 24',
  AI_SOUND_PARAM_ST: '32*2 8*5 152',
  AI_STANDARD_INFO_BANK: '16 8*2 16 8*2 192 16*2 8*5 56 16*2 8*5 56 16*2 8*5 56 16*2 8*5 56 256',
  ATK_PARAM_ST: '32*11 16*31 8*20 1*8 8*2 1*6 2 8*2 32*5 16*2 32*2',
  BEHAVIOR_PARAM_ST: '32*2 8*2 16 32*4 8*2 16',
  BULLET_PARAM_ST: '32*32 16*5 8*16 3*2 1*6 2 1*6 4 24',
  CACL_CORRECT_GRAPH_ST: '32*20',
  CHARACTER_INIT_PARAM: '32*43 16*11 8*35 4*2 8*2 32*15 8*6 16',
  CHARMAKEMENUTOP_PARAM_ST: '32*5 8 88',
  CHARMAKEMENU_LISTITEM_PARAM_ST: '32*2 8 56',
  DECAL_PARAM_ST: '32*9 4 1 2 4 1*7 14 16*2 32*7 8*2 112',
  DUNGEON_FEATURE_PARAM_ST: '32 8*4 32*7',
  DUNGEON_SUB_FEAT_LOT_PARAM: '32*2 8*10 16 32*10',
  ENEMY_STANDARD_INFO_BANK: '32 16*2 32*9 160 8*3 40 16*4 384',
  EQUIP_MTRL_SET_PARAM_ST: '32*5 8*5 1*5 3 48',
  EQUIP_PARAM_ACCESSORY_ST: '32*8 16*5 8*6 32*3 1*3 5 24',
  EQUIP_PARAM_GOODS_ST: '32*11 16*6 8*10 1*45 3 16 8*4 16 32*4 8*2 16 32*2',
  EQUIP_PARAM_PROTECTOR_ST: '32*40 16*23 8*10 1*57 7 32*7 16 1*16 8*2 16 64',
  EQUIP_PARAM_WEAPON_ST: '32*43 16*2 32*2 16*20 8*32 1*24 6 1*7 3 8*3 16*25 8*2',
  FACE_GEN_PARAM_ST: '8*136',
  FACE_PARAM_ST: '8*172',
  FACE_RANGE_PARAM_ST: '32*146',
  GAME_AREA_PARAM_ST: '32*3 16*10',
  GAME_MAP_PARAM_ST: '8*4',
  GEMEFFECT_PARAM_ST: '32*6 16 14 2 32*2',
  GEM_CATEGORY_PARAM_ST: '32*5 1*7 7 18 32*8',
  GEM_DROP_DOPING_PARAM_ST: '32*18',
  GEM_DROP_MODIFY_PARAM_ST: '32*31',
  GEM_GEN_PARAM_ST: '1 31 32*2 1 31 32*6 8 24 32*24 1*4 28',
  HIT_MTRL_PARAM_ST: '32*3 2*4 24',
  HOLYGRAIL_EX_PARAM_ST: '8*2 16 8*4 32*2 8*8 32*3 8*20 32*8 8*4 192 32*5',
  ITEMLOT_LVDEP_PARAM_ST: '32*2',
  ITEMLOT_PARAM_ST: '32*16 16*16 32*10 8*10 1*16',
  KNOCKBACK_PARAM_ST: '32*30 64',
  LOCK_CAM_PARAM_ST: '32*8',
  MAGIC_PARAM_ST: '32*2 16*9 8*14 16 8*2 1*18 6 1*8',
  MENUPROPERTY_LAYOUT: '128 32*4',
  MENUPROPERTY_SPEC: '32*3 8*2 144',
  MENU_PARAM_COLOR_TABLE_ST: '8*4',
  MENU_VALUE_TABLE_SPEC: '32*2 8 24',
  MOVE_PARAM_ST: '32*35 8*4',
  NPC_PARAM_ST: '32*60 16*23 8*39 1*32 3 1*3 2 1*16 32 16 8*2 32*3 16*2 32*8',
  NPC_THINK_PARAM_ST: '32*12 16*16 8*16 1*8 24 16*4 32*2 16*2 32*2 8*8 32 8*2 48',
  OBJECT_PARAM_ST: '16*4 8 1*11 5 8 32 8*2 16 32 64',
  OBJ_ACT_PARAM_ST: '32*5 16*3 8*2 32 8*6 16 32*2',
  PROTECTOR_GEN_PARAM_ST: '32*11',
  QWC_CHANGE_PARAM_ST: '16*8',
  QWC_JUDGE_PARAM_ST: '16*8',
  RAGDOLL_PARAM_ST: '32*8 8*2 112',
  REINFORCE_PARAM_PROTECTOR_ST: '32*11 8*4',
  REINFORCE_PARAM_WEAPON_ST: '32*20 8*7 72',
  RESIDENT_FX_PARAM_ST: '32*2 64',
  RETURN_POINT_PARAM_ST: '16*2 32*2 8*2 144',
  RITUAL_REQUIRED_MAT_PARAM: '32*11',
  SHOP_LINEUP_PARAM: '32*5 16 8*2 16 48',
  SKELETON_PARAM_ST: '32 16*18 8*6 16',
  SP_EFFECT_PARAM_ST: '32*78 16*4 8*22 16 8*2 16 8*3 1*67 5 32*7 8 1*2 6 8*2 32*13 8*4 32*19 16*2',
  SP_EFFECT_VFX_PARAM_ST: '32*9 16*3 8*4 1*13 3 32 96',
  TALK_PARAM_ST: '32*17',
  THROW_INFO_BANK: '32*11 16*4 8*7 1*3 5 32',
  WEAPON_GEN_PARAM_ST: '32*11 8*4',
  WIND_PARAM_ST: '16*2 32 960 1*3 5 24 32*9 704 1*2 6 24 32*9 704',
};

const layouts = new Map(
  Object.entries(definitions).map(([name, text]) => {
    const ranges = [];
    let pos = 0;
    for (const token of text.split(' ')) {
      const [bits, count = 1] = token.split('*').map(Number);
      for (let i = 0; i < count; i++) {
        const field = [];
        for (let left = bits; left > 0; ) {
          const shift = pos % 8;
          const size = Math.min(8 - shift, left);
          field.push([pos >>> 3, ((1 << size) - 1) << shift]);
          left -= size;
          pos += size;
        }
        ranges.push(field);
      }
    }
    return [name, { ranges, width: pos / 8 }];
  }),
);

function layout(header, width) {
  const name = header.toString('latin1', 12, 44).split('\0')[0].trim();
  const entry = layouts.get(name);
  return entry?.width === width ? entry.ranges : undefined;
}

// A multi-byte value must be taken entirely from one source, even if some
// of its bytes match vanilla. Packed flags in the same byte remain independent.
function combine(ranges, vanilla, earlier, later, stats) {
  const out = Buffer.from(earlier);
  for (const field of ranges) {
    const changed = (a, b) => field.some(([i, mask]) => (a[i] ^ b[i]) & mask);
    if (!changed(vanilla, later) || !changed(earlier, later)) continue;
    if (changed(vanilla, earlier)) stats.conflicts++;
    for (const [i, mask] of field) out[i] = (out[i] & ~mask) | (later[i] & mask);
  }
  return out;
}
module.exports = { layout, combine };
