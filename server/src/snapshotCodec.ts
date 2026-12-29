import type {
  ActiveHazardSnapshot,
  CarSnapshot,
  ItemPadSnapshot,
  NetSimEvent,
  RacePhase,
  RaceResultEntry,
  RaceStateSnapshot,
} from "@dbr/shared";
import type { RaceSimulation } from "../../client/src/gameplay/sim/raceSim";
import type {
  SimCarState,
  SimEvent,
  SimHazard,
  SimItemPad,
} from "../../client/src/gameplay/sim/types";

function r3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function r4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function encodeCarSnapshot(car: SimCarState): CarSnapshot {
  return {
    playerId: car.id,
    x: r3(car.x),
    y: r3(car.y),
    z: r3(car.z),
    yaw: r3(car.yaw),
    vx: r3(car.vx),
    vy: r3(car.vy),
    vz: r3(car.vz),
    speed: r3(car.speed),
    steerAngle: r3(car.steerAngle),
    drifting: car.drifting,
    driftCharge: r3(car.driftChargeNormalized),
    lap: car.lap,
    checkpoint: car.checkpoint,
    raceProgress: r4(car.raceProgress),
    place: car.place,
    finishedAtMs: car.finishedAtMs,
    heldPowerUp: car.heldPowerUp,
    heldCharges: car.heldCharges,
    activeBuffs: car.activeBuffs.map((buff) => ({
      id: buff.id,
      remainingSec: r3(buff.remainingSec),
    })),
    lastAckInputSeq: car.lastAckInputSeq,

    driftDir: car.driftDir,
    driftTier: car.driftTier,
    braking: car.braking,
    reversing: car.reversing,
    groundPitch: r3(car.groundPitch),
    spinoutSec: r3(car.spinoutSec),
    spinoutVisualYaw: r3(car.spinoutVisualYaw),
    boostSec: r3(car.boostSec),
    boostSource: car.boostSource,
    rouletteSec: r3(car.rouletteSec),
    rouletteDisplay: car.rouletteDisplay,
    sunblockSprayAnimSec: r3(car.sunblockSprayAnimSec),
    sodaPourAnimSec: r3(car.sodaPourAnimSec),
    sodaTossAnimSec: r3(car.sodaTossAnimSec),
    thongActiveSec: r3(car.thongActiveSec),
    thongSwingPos: r3(car.thongSwingPos),
    thongScoopedVictimId: car.thongScoopedVictimId,
    surface: car.surface,
    airtimeSec: r3(car.airtimeSec),
    airTrickDone: car.airTrickDone,
    hydroplaneSec: r3(car.hydroplaneSec),
  };
}

export function encodeHazardSnapshot(hazard: SimHazard): ActiveHazardSnapshot {
  const snap: ActiveHazardSnapshot = {
    hazardId: hazard.id,
    powerUpId: hazard.powerUpId,
    ownerId: hazard.ownerId,
    x: r3(hazard.x),
    y: r3(hazard.y),
    z: r3(hazard.z),
    vx: r3(hazard.vx),
    vz: r3(hazard.vz),
    yaw: r3(hazard.yaw),
    ttlSec: r3(hazard.ttlSec),
    targetId: hazard.targetId,
    phase: hazard.phase,
  };

  if (hazard.variant !== undefined) snap.variant = hazard.variant;
  if (hazard.rollAngle !== undefined) snap.rollAngle = r3(hazard.rollAngle);
  if (hazard.ageSec !== undefined) snap.ageSec = r3(hazard.ageSec);
  if (hazard.distanceTraveled !== undefined) {
    snap.distanceTraveled = r3(hazard.distanceTraveled);
  }
  if (hazard.maxRangeMeters !== undefined) {
    snap.maxRangeMeters = r3(hazard.maxRangeMeters);
  }

  return snap;
}

export function encodeItemPadSnapshot(pad: SimItemPad): ItemPadSnapshot {
  return {
    padId: pad.id,
    available: pad.available,
  };
}

export function encodeSimEvent(event: SimEvent): NetSimEvent {
  switch (event.type) {
    case "item_pickup":
      return {
        ...event,
        x: r3(event.x),
        z: r3(event.z),
      };
    case "wall_bump":
      return {
        ...event,
        intensity: r3(event.intensity),
      };
    case "car_bump":
      return {
        ...event,
        intensity: r3(event.intensity),
      };
    case "ramp_launch":
      return {
        ...event,
        speed: r3(event.speed),
      };
    default:
      return event;
  }
}

export function encodeRaceSnapshot(args: {
  sim: RaceSimulation;
  serverTick: number;
  serverTimeMs: number;
  phase: RacePhase;
  finishGraceRemainingSec?: number;
  events?: readonly SimEvent[];
}): RaceStateSnapshot {
  const { sim, serverTick, serverTimeMs, phase, finishGraceRemainingSec, events } = args;

  const snapshot: RaceStateSnapshot = {
    serverTick,
    serverTimeMs,
    phase,
    countdownRemainingSec: r3(sim.countdownSec),
    elapsedRaceMs: Math.round(sim.raceElapsedMs),
    cars: sim.cars.map(encodeCarSnapshot),
    hazards: sim.hazards.map(encodeHazardSnapshot),
    itemPads: sim.itemPads.map(encodeItemPadSnapshot),
  };

  if (finishGraceRemainingSec !== undefined) {
    snapshot.finishGraceRemainingSec = r3(finishGraceRemainingSec);
  }

  if (events && events.length > 0) {
    snapshot.events = events.map(encodeSimEvent);
  }

  return snapshot;
}

export function encodeRaceResults(sim: RaceSimulation): RaceResultEntry[] {
  const sorted = [...sim.cars].sort((a, b) => {
    if (a.place !== b.place) return a.place - b.place;
    if (a.finishedAtMs !== null && b.finishedAtMs !== null) {
      return a.finishedAtMs - b.finishedAtMs;
    }
    if (a.finishedAtMs !== null) return -1;
    if (b.finishedAtMs !== null) return 1;
    return b.raceProgress - a.raceProgress;
  });

  return sorted.map((car, index) => ({
    playerId: car.id,
    name: car.name,
    carId: car.carId,
    colorId: car.colorId,
    tuningId: car.tuningId,
    place: index + 1,
    finishTimeMs: car.finishedAtMs,
  }));
}
