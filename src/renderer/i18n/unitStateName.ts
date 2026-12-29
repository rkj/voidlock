import { t } from "@src/renderer/i18n";
import { I18nKeys } from "@src/renderer/i18n/keys";

const states = I18nKeys.units.state;
const actions = I18nKeys.units.action;

/** What the engine calls a soldier's state, and its translation. */
const STATE_KEYS: Record<string, string> = {
  "Idle": states.idle,
  "Moving": states.moving,
  "Attacking": states.attacking,
  "Waiting for Door": states.waiting_for_door,
  "Channeling": states.channeling,
  "Extracted": states.extracted,
};

/** The names of what a soldier is doing: AI plans and command types. */
const ACTION_KEYS: Record<string, string> = {
  "Engaging": actions.engaging,
  "Escorting": actions.escorting,
  "Exploring": actions.exploring,
  "Extracting": actions.extracting,
  "Falling Back": actions.falling_back,
  "Fleeing": actions.fleeing,
  "Following": actions.following,
  "Grouping Up": actions.grouping_up,
  "Hunting": actions.hunting,
  "Kiting": actions.kiting,
  "Moving To Use Item": actions.using_item,
  "Overwatching": actions.overwatching,
  "Picking up": actions.picking_up,
  "Recovering": actions.recovering,
  "Retreating": actions.retreating,
  "MOVE_TO": actions.move_to,
  "OPEN_DOOR": actions.open_door,
  "LOCK_DOOR": actions.lock_door,
  "STOP": actions.stop,
  "SET_ENGAGEMENT": actions.set_engagement,
  "RESUME_AI": actions.resume_ai,
  "USE_ITEM": actions.use_item,
  "OVERWATCH_POINT": actions.overwatch_point,
  "EXPLORE": actions.explore,
  "PICKUP": actions.pickup,
  "ESCORT_UNIT": actions.escort_unit,
  "EXTRACT": actions.extract,
};

export function unitStateName(state: string): string {
  const key = STATE_KEYS[state];
  return key ? t(key) : state;
}

/** A name the player's own order already carries is left as it is. */
export function unitActionName(action: string): string {
  const key = ACTION_KEYS[action];
  return key ? t(key) : action;
}
