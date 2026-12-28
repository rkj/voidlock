import type { Unit } from "@src/shared/types";

/**
 * The AI holds a soldier's fire to get them somewhere. The policy they had,
 * often the player's choice, is kept to be given back (voidlock-exnx6).
 */
export function holdFire(unit: Unit): Unit {
  const alreadyHeld = unit.engagementPolicySource === "Autonomous";
  return {
    ...unit,
    engagementPolicy: "IGNORE",
    engagementPolicySource: "Autonomous",
    heldPolicy: alreadyHeld
      ? unit.heldPolicy
      : {
          policy: unit.engagementPolicy,
          source: unit.engagementPolicySource,
        },
  };
}

/** Gives back what `holdFire` took. A unit whose fire is not held is as it was. */
export function releaseHoldFire(unit: Unit): Unit {
  if (unit.engagementPolicySource !== "Autonomous") return unit;
  return {
    ...unit,
    engagementPolicy: unit.heldPolicy?.policy ?? "ENGAGE",
    engagementPolicySource: unit.heldPolicy?.source,
    heldPolicy: undefined,
  };
}
