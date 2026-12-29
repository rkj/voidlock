import { EnemyType } from "@src/shared/types/units";
import { type I18nKey, I18nKeys, t } from "./index";

const NAME_KEYS: Record<EnemyType, I18nKey> = {
  [EnemyType.XenoMite]: I18nKeys.enemy.name.xeno_mite,
  [EnemyType.WarriorDrone]: I18nKeys.enemy.name.warrior_drone,
  [EnemyType.PraetorianGuard]: I18nKeys.enemy.name.praetorian_guard,
  [EnemyType.SpitterAcid]: I18nKeys.enemy.name.spitter_acid,
  [EnemyType.SwarmMelee]: I18nKeys.enemy.name.swarm_melee,
  [EnemyType.Hive]: I18nKeys.enemy.name.hive,
  [EnemyType.Boss]: I18nKeys.enemy.name.boss,
  [EnemyType.AlienScout]: I18nKeys.enemy.name.alien_scout,
  [EnemyType.Grunt]: I18nKeys.enemy.name.grunt,
  [EnemyType.Melee]: I18nKeys.enemy.name.melee,
  [EnemyType.Tutorial]: I18nKeys.enemy.name.tutorial,
  [EnemyType.Lurker]: I18nKeys.enemy.name.lurker,
  [EnemyType.AcidMarksman]: I18nKeys.enemy.name.acid_marksman,
  [EnemyType.BroodTender]: I18nKeys.enemy.name.brood_tender,
  [EnemyType.Breacher]: I18nKeys.enemy.name.breacher,
  [EnemyType.SignalLeech]: I18nKeys.enemy.name.signal_leech,
};

export function isEnemyType(type: string): boolean {
  return Object.values<string>(EnemyType).includes(type);
}

/** The name a player reads for an enemy type; an unknown type keeps its id. */
export function enemyName(type: string): string {
  const key = (NAME_KEYS as Partial<Record<string, I18nKey>>)[type];
  return key ? t(key) : type;
}
