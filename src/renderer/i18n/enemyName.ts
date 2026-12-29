import { EnemyType } from "@src/shared/types/units";
import { I18nKeys, t } from "./index";

const ENEMY_KEYS: Record<EnemyType, keyof typeof I18nKeys.enemy.name> = {
  [EnemyType.XenoMite]: "xeno_mite",
  [EnemyType.WarriorDrone]: "warrior_drone",
  [EnemyType.PraetorianGuard]: "praetorian_guard",
  [EnemyType.SpitterAcid]: "spitter_acid",
  [EnemyType.SwarmMelee]: "swarm_melee",
  [EnemyType.Hive]: "hive",
  [EnemyType.Boss]: "boss",
  [EnemyType.AlienScout]: "alien_scout",
  [EnemyType.Grunt]: "grunt",
  [EnemyType.Melee]: "melee",
  [EnemyType.Tutorial]: "tutorial",
  [EnemyType.Lurker]: "lurker",
  [EnemyType.AcidMarksman]: "acid_marksman",
  [EnemyType.BroodTender]: "brood_tender",
  [EnemyType.Breacher]: "breacher",
  [EnemyType.SignalLeech]: "signal_leech",
};

export function isEnemyType(type: string): boolean {
  return Object.values<string>(EnemyType).includes(type);
}

/** The name a player reads for an enemy type; an unknown type keeps its id. */
export function enemyName(type: string): string {
  const key = (ENEMY_KEYS as Partial<Record<string, keyof typeof I18nKeys.enemy.name>>)[type];
  return key ? t(I18nKeys.enemy.name[key]) : type;
}

export function enemyDescription(type: string): string | undefined {
  if (!isEnemyType(type)) return undefined;
  return t(I18nKeys.enemy.description[ENEMY_KEYS[type as EnemyType]]);
}
