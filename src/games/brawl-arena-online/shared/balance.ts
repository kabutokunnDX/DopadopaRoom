export interface ArenaCommonBalance {
  hp: number;
  atkDmg: number;
  atkCd: number;
  atkRange: number;
  dodgeCd: number;
  dodgeDur: number;
  dodgeSpd: number;
  dodgeInv: number;
}

export interface ArenaPack0Balance {
  sp: number;
  s1Cd: number;
  s1Dmg: number;
  s1Spd: number;
  s1MinFrames: number;
  s1SpanFrames: number;
  s1HitRadius: number;
  s1Stun: number;
  s2Cd: number;
  s2Dmg: number;
  s2Radius: number;
  s2Knock: number;
  s2CrateDmg: number;
  ultDur: number;
  ultInterval: number;
  ultDmg: number;
  ultRange: number;
  ultSpdMul: number;
  ultKnock: number;
}

export interface ArenaPack1Balance {
  sp: number;
  s1Cd: number;
  s1Spd: number;
  s1MinFrames: number;
  s1SpanFrames: number;
  s2Cd: number;
  s2Dmg: number;
  s2Radius: number;
  s2MinDist: number;
  s2MaxDist: number;
  s2Knock: number;
  s2CrateDmg: number;
  ultDur: number;
  ultInterval: number;
  ultDmg: number;
  ultRange: number;
  ultWidth: number;
  ultSpdMul: number;
  ultKnock: number;
}

export interface ArenaPack2Balance {
  sp: number;
  s1Cd: number;
  s1Dmg: number;
  s1Spd: number;
  s1Radius: number;
  s1Life: number;
  s1DotTicks: number;
  s2Cd: number;
  s2Dmg: number;
  s2Radius: number;
  s2Knock: number;
  s2Stun: number;
  s2CrateDmg: number;
  ultDarkTicks: number;
}

export interface ArenaPack3Balance {
  sp: number;
  s1Cd: number;
  s1Dur: number;
  s1SpdMul: number;
  s1ExitDmg: number;
  s1ExitRadius: number;
  s1ExitKnock: number;
  s1ExitStun: number;
  s1ExitCrateDmg: number;
  s2Cd: number;
  s2Dmg: number;
  s2Radius: number;
  s2Offset: number;
  s2Knock: number;
  s2Stun: number;
  s2CrateDmg: number;
  ultDur: number;
  ultInterval: number;
  ultDmg: number;
  ultRadius: number;
  ultSpdMul: number;
  ultKnock: number;
  ultCrateDmg: number;
}

export interface ArenaPack4Balance {
  sp: number;
  s1Cd: number;
  s1Dur: number;
  s1FireInterval: number;
  s1OrbitRadius: number;
  s1OrbitSpd: number;
  s1OrbitDmg: number;
  s1OrbitKnock: number;
  s1OrbitHitCd: number;
  s1ShotDmg: number;
  s1ShotSpd: number;
  s1ShotRadius: number;
  s1ShotLife: number;
  s1ShotKnock: number;
  s1CrateDmg: number;
  s2Cd: number;
  s2Dur: number;
  s2SpdMul: number;
  ultMinDist: number;
  ultMaxDist: number;
  ultDur: number;
  ultInterval: number;
  ultDmg: number;
  ultPullRadius: number;
  ultPullForce: number;
  ultCoreRadius: number;
  ultCrateDmg: number;
}

export interface ArenaPack5Balance {
  sp: number;
  s1Cd: number;
  s1Dmg: number;
  s1Range: number;
  s1Width: number;
  s1ChainRange: number;
  s1ChainDmg: number;
  s1CrateDmg: number;
  s2Cd: number;
  s2SpdMul: number;
  s2Drain: number;
  s2Regen: number;
  s2KillGain: number;
  ultDur: number;
  ultS1RangeMul: number;
  ultS1WidthMul: number;
  ultS1DmgMul: number;
  ultS1CdMul: number;
  ultS2SpdMul: number;
}

export interface ArenaPack6Balance {
  sp: number;
  s1Cd: number;
  s1Count: number;
  s1Spread: number;
  s1Dmg: number;
  s1Spd: number;
  s1Radius: number;
  s1Life: number;
  s1Knock: number;
  s1SlowTicks: number;
  s1SlowMul: number;
  s1CrateDmg: number;
  s2Cd: number;
  s2Dur: number;
  s2DmgCut: number;
  s2Heal: number;
  s2PulseDmg: number;
  s2PulseRadius: number;
  s2PulseKnock: number;
  s2PulseSlowTicks: number;
  s2PulseSlowMul: number;
  s2CrateDmg: number;
  ultMinDist: number;
  ultMaxDist: number;
  ultDur: number;
  ultInterval: number;
  ultDmg: number;
  ultRadius: number;
  ultSlowTicks: number;
  ultSlowMul: number;
  ultCrateDmg: number;
}

export interface ArenaPack7Balance {
  sp: number;
  s1Cd: number;
  s1Dmg: number;
  s1BounceDmgBonus: number;
  s1Spd: number;
  s1Radius: number;
  s1Life: number;
  s1Bounces: number;
  s1Knock: number;
  s1CrateDmg: number;
  s2Cd: number;
  s2Offset: number;
  s2ArmTicks: number;
  s2Dur: number;
  s2TrigRadius: number;
  s2BlastRadius: number;
  s2Dmg: number;
  s2Knock: number;
  s2Stun: number;
  s2MaxCount: number;
  s2CrateDmg: number;
  ultMinDist: number;
  ultMaxDist: number;
  ultHp: number;
  ultDur: number;
  ultRange: number;
  ultFireInterval: number;
  ultDmg: number;
  ultShotSpd: number;
  ultShotLife: number;
  ultCrateDmg: number;
}

export interface ArenaBalanceConfig {
  common: ArenaCommonBalance;
  pack0: ArenaPack0Balance;
  pack1: ArenaPack1Balance;
  pack2: ArenaPack2Balance;
  pack3: ArenaPack3Balance;
  pack4: ArenaPack4Balance;
  pack5: ArenaPack5Balance;
  pack6: ArenaPack6Balance;
  pack7: ArenaPack7Balance;
  disabledPacks: number[];
}

export interface BalanceRange {
  min: number;
  max: number;
  step: number;
  integer?: boolean;
}

export const ARENA_BALANCE_LIMITS: {
  common: Record<keyof ArenaCommonBalance, BalanceRange>;
  pack0: Record<keyof ArenaPack0Balance, BalanceRange>;
  pack1: Record<keyof ArenaPack1Balance, BalanceRange>;
  pack2: Record<keyof ArenaPack2Balance, BalanceRange>;
  pack3: Record<keyof ArenaPack3Balance, BalanceRange>;
  pack4: Record<keyof ArenaPack4Balance, BalanceRange>;
  pack5: Record<keyof ArenaPack5Balance, BalanceRange>;
  pack6: Record<keyof ArenaPack6Balance, BalanceRange>;
  pack7: Record<keyof ArenaPack7Balance, BalanceRange>;
} = {
  common: {
    hp: { min: 30, max: 500, step: 5, integer: true },
    atkDmg: { min: 1, max: 50, step: 1, integer: true },
    atkCd: { min: 6, max: 120, step: 1, integer: true },
    atkRange: { min: 20, max: 120, step: 2, integer: true },
    dodgeCd: { min: 15, max: 360, step: 5, integer: true },
    dodgeDur: { min: 4, max: 40, step: 1, integer: true },
    dodgeSpd: { min: 3, max: 25, step: 0.5 },
    dodgeInv: { min: 0, max: 60, step: 1, integer: true },
  },
  pack0: {
    sp: { min: 1, max: 6, step: 0.1 },
    s1Cd: { min: 20, max: 600, step: 5, integer: true },
    s1Dmg: { min: 1, max: 100, step: 1, integer: true },
    s1Spd: { min: 4, max: 25, step: 0.5 },
    s1MinFrames: { min: 2, max: 30, step: 1, integer: true },
    s1SpanFrames: { min: 2, max: 40, step: 1, integer: true },
    s1HitRadius: { min: 8, max: 80, step: 2, integer: true },
    s1Stun: { min: 0, max: 90, step: 1, integer: true },
    s2Cd: { min: 20, max: 600, step: 5, integer: true },
    s2Dmg: { min: 1, max: 100, step: 1, integer: true },
    s2Radius: { min: 40, max: 350, step: 5, integer: true },
    s2Knock: { min: 0, max: 50, step: 1, integer: true },
    s2CrateDmg: { min: 1, max: 10, step: 1, integer: true },
    ultDur: { min: 10, max: 120, step: 1, integer: true },
    ultInterval: { min: 2, max: 20, step: 1, integer: true },
    ultDmg: { min: 1, max: 50, step: 1, integer: true },
    ultRange: { min: 40, max: 350, step: 5, integer: true },
    ultSpdMul: { min: 0, max: 2.5, step: 0.05 },
    ultKnock: { min: 0, max: 25, step: 1, integer: true },
  },
  pack1: {
    sp: { min: 1, max: 6, step: 0.1 },
    s1Cd: { min: 20, max: 600, step: 5, integer: true },
    s1Spd: { min: 4, max: 25, step: 0.5 },
    s1MinFrames: { min: 2, max: 30, step: 1, integer: true },
    s1SpanFrames: { min: 2, max: 40, step: 1, integer: true },
    s2Cd: { min: 20, max: 600, step: 5, integer: true },
    s2Dmg: { min: 1, max: 100, step: 1, integer: true },
    s2Radius: { min: 30, max: 300, step: 5, integer: true },
    s2MinDist: { min: 10, max: 200, step: 5, integer: true },
    s2MaxDist: { min: 80, max: 650, step: 5, integer: true },
    s2Knock: { min: 0, max: 50, step: 1, integer: true },
    s2CrateDmg: { min: 1, max: 10, step: 1, integer: true },
    ultDur: { min: 8, max: 120, step: 1, integer: true },
    ultInterval: { min: 2, max: 20, step: 1, integer: true },
    ultDmg: { min: 1, max: 50, step: 1, integer: true },
    ultRange: { min: 150, max: 1200, step: 10, integer: true },
    ultWidth: { min: 16, max: 150, step: 2, integer: true },
    ultSpdMul: { min: 0, max: 2.5, step: 0.05 },
    ultKnock: { min: 0, max: 25, step: 1, integer: true },
  },
  pack2: {
    sp: { min: 1, max: 6, step: 0.1 },
    s1Cd: { min: 20, max: 600, step: 5, integer: true },
    s1Dmg: { min: 1, max: 100, step: 1, integer: true },
    s1Spd: { min: 2, max: 20, step: 0.2 },
    s1Radius: { min: 6, max: 60, step: 1, integer: true },
    s1Life: { min: 20, max: 300, step: 5, integer: true },
    s1DotTicks: { min: 0, max: 600, step: 10, integer: true },
    s2Cd: { min: 20, max: 600, step: 5, integer: true },
    s2Dmg: { min: 1, max: 100, step: 1, integer: true },
    s2Radius: { min: 40, max: 400, step: 5, integer: true },
    s2Knock: { min: 0, max: 60, step: 1, integer: true },
    s2Stun: { min: 0, max: 90, step: 1, integer: true },
    s2CrateDmg: { min: 1, max: 10, step: 1, integer: true },
    ultDarkTicks: { min: 60, max: 900, step: 15, integer: true },
  },
  pack3: {
    sp: { min: 1, max: 6, step: 0.1 },
    s1Cd: { min: 20, max: 600, step: 5, integer: true },
    s1Dur: { min: 30, max: 420, step: 10, integer: true },
    s1SpdMul: { min: 0.2, max: 4, step: 0.05 },
    s1ExitDmg: { min: 0, max: 100, step: 1, integer: true },
    s1ExitRadius: { min: 20, max: 260, step: 4, integer: true },
    s1ExitKnock: { min: 0, max: 40, step: 1, integer: true },
    s1ExitStun: { min: 0, max: 60, step: 1, integer: true },
    s1ExitCrateDmg: { min: 0, max: 10, step: 1, integer: true },
    s2Cd: { min: 20, max: 600, step: 5, integer: true },
    s2Dmg: { min: 1, max: 120, step: 1, integer: true },
    s2Radius: { min: 30, max: 300, step: 5, integer: true },
    s2Offset: { min: 0, max: 160, step: 4, integer: true },
    s2Knock: { min: 0, max: 50, step: 1, integer: true },
    s2Stun: { min: 0, max: 90, step: 1, integer: true },
    s2CrateDmg: { min: 1, max: 10, step: 1, integer: true },
    ultDur: { min: 30, max: 360, step: 5, integer: true },
    ultInterval: { min: 2, max: 30, step: 1, integer: true },
    ultDmg: { min: 1, max: 50, step: 1, integer: true },
    ultRadius: { min: 20, max: 120, step: 2, integer: true },
    ultSpdMul: { min: 0.2, max: 4, step: 0.05 },
    ultKnock: { min: 0, max: 25, step: 1, integer: true },
    ultCrateDmg: { min: 1, max: 10, step: 1, integer: true },
  },
  pack4: {
    sp: { min: 1, max: 6, step: 0.1 },
    s1Cd: { min: 20, max: 600, step: 5, integer: true },
    s1Dur: { min: 60, max: 900, step: 10, integer: true },
    s1FireInterval: { min: 5, max: 120, step: 5, integer: true },
    s1OrbitRadius: { min: 20, max: 120, step: 2, integer: true },
    s1OrbitSpd: { min: 0.01, max: 0.3, step: 0.005 },
    s1OrbitDmg: { min: 1, max: 80, step: 1, integer: true },
    s1OrbitKnock: { min: 0, max: 40, step: 1, integer: true },
    s1OrbitHitCd: { min: 6, max: 90, step: 2, integer: true },
    s1ShotDmg: { min: 1, max: 100, step: 1, integer: true },
    s1ShotSpd: { min: 2, max: 22, step: 0.5 },
    s1ShotRadius: { min: 5, max: 36, step: 1, integer: true },
    s1ShotLife: { min: 15, max: 240, step: 5, integer: true },
    s1ShotKnock: { min: 0, max: 40, step: 1, integer: true },
    s1CrateDmg: { min: 0, max: 10, step: 1, integer: true },
    s2Cd: { min: 20, max: 600, step: 5, integer: true },
    s2Dur: { min: 20, max: 480, step: 10, integer: true },
    s2SpdMul: { min: 1.05, max: 3.5, step: 0.05 },
    ultMinDist: { min: 0, max: 200, step: 5, integer: true },
    ultMaxDist: { min: 80, max: 550, step: 5, integer: true },
    ultDur: { min: 30, max: 600, step: 10, integer: true },
    ultInterval: { min: 2, max: 60, step: 1, integer: true },
    ultDmg: { min: 1, max: 80, step: 1, integer: true },
    ultPullRadius: { min: 60, max: 450, step: 5, integer: true },
    ultPullForce: { min: 0.2, max: 8, step: 0.1 },
    ultCoreRadius: { min: 12, max: 120, step: 2, integer: true },
    ultCrateDmg: { min: 0, max: 10, step: 1, integer: true },
  },
  pack5: {
    sp: { min: 1, max: 6, step: 0.1 },
    s1Cd: { min: 20, max: 600, step: 5, integer: true },
    s1Dmg: { min: 1, max: 100, step: 1, integer: true },
    s1Range: { min: 100, max: 900, step: 10, integer: true },
    s1Width: { min: 10, max: 140, step: 2, integer: true },
    s1ChainRange: { min: 60, max: 600, step: 10, integer: true },
    s1ChainDmg: { min: 0, max: 100, step: 1, integer: true },
    s1CrateDmg: { min: 0, max: 10, step: 1, integer: true },
    s2Cd: { min: 0, max: 120, step: 1, integer: true },
    s2SpdMul: { min: 1.05, max: 3.5, step: 0.05 },
    s2Drain: { min: 0.1, max: 5, step: 0.05 },
    s2Regen: { min: 0.02, max: 3, step: 0.02 },
    s2KillGain: { min: 0, max: 100, step: 5, integer: true },
    ultDur: { min: 60, max: 900, step: 15, integer: true },
    ultS1RangeMul: { min: 1, max: 2.5, step: 0.05 },
    ultS1WidthMul: { min: 1, max: 3, step: 0.05 },
    ultS1DmgMul: { min: 1, max: 2.5, step: 0.05 },
    ultS1CdMul: { min: 0.1, max: 1, step: 0.05 },
    ultS2SpdMul: { min: 1.1, max: 4, step: 0.05 },
  },
  pack6: {
    sp: { min: 1, max: 6, step: 0.1 },
    s1Cd: { min: 20, max: 600, step: 5, integer: true },
    s1Count: { min: 1, max: 7, step: 1, integer: true },
    s1Spread: { min: 0, max: 0.6, step: 0.02 },
    s1Dmg: { min: 1, max: 60, step: 1, integer: true },
    s1Spd: { min: 3, max: 20, step: 0.5 },
    s1Radius: { min: 4, max: 24, step: 1, integer: true },
    s1Life: { min: 15, max: 200, step: 5, integer: true },
    s1Knock: { min: 0, max: 30, step: 1, integer: true },
    s1SlowTicks: { min: 0, max: 240, step: 10, integer: true },
    s1SlowMul: { min: 0.25, max: 1, step: 0.05 },
    s1CrateDmg: { min: 0, max: 10, step: 1, integer: true },
    s2Cd: { min: 20, max: 600, step: 5, integer: true },
    s2Dur: { min: 30, max: 360, step: 10, integer: true },
    s2DmgCut: { min: 0, max: 0.85, step: 0.05 },
    s2Heal: { min: 0, max: 60, step: 2, integer: true },
    s2PulseDmg: { min: 0, max: 80, step: 1, integer: true },
    s2PulseRadius: { min: 40, max: 260, step: 5, integer: true },
    s2PulseKnock: { min: 0, max: 40, step: 1, integer: true },
    s2PulseSlowTicks: { min: 0, max: 300, step: 10, integer: true },
    s2PulseSlowMul: { min: 0.25, max: 1, step: 0.05 },
    s2CrateDmg: { min: 0, max: 10, step: 1, integer: true },
    ultMinDist: { min: 0, max: 200, step: 5, integer: true },
    ultMaxDist: { min: 80, max: 520, step: 5, integer: true },
    ultDur: { min: 60, max: 600, step: 10, integer: true },
    ultInterval: { min: 4, max: 60, step: 1, integer: true },
    ultDmg: { min: 1, max: 50, step: 1, integer: true },
    ultRadius: { min: 60, max: 340, step: 5, integer: true },
    ultSlowTicks: { min: 10, max: 240, step: 10, integer: true },
    ultSlowMul: { min: 0.2, max: 0.95, step: 0.05 },
    ultCrateDmg: { min: 0, max: 10, step: 1, integer: true },
  },
  pack7: {
    sp: { min: 1, max: 6, step: 0.1 },
    s1Cd: { min: 20, max: 600, step: 5, integer: true },
    s1Dmg: { min: 1, max: 60, step: 1, integer: true },
    s1BounceDmgBonus: { min: 0, max: 30, step: 1, integer: true },
    s1Spd: { min: 3, max: 20, step: 0.5 },
    s1Radius: { min: 4, max: 24, step: 1, integer: true },
    s1Life: { min: 20, max: 240, step: 5, integer: true },
    s1Bounces: { min: 0, max: 5, step: 1, integer: true },
    s1Knock: { min: 0, max: 30, step: 1, integer: true },
    s1CrateDmg: { min: 0, max: 10, step: 1, integer: true },
    s2Cd: { min: 20, max: 600, step: 5, integer: true },
    s2Offset: { min: 0, max: 140, step: 4, integer: true },
    s2ArmTicks: { min: 0, max: 120, step: 3, integer: true },
    s2Dur: { min: 120, max: 1800, step: 30, integer: true },
    s2TrigRadius: { min: 16, max: 80, step: 2, integer: true },
    s2BlastRadius: { min: 40, max: 220, step: 5, integer: true },
    s2Dmg: { min: 1, max: 80, step: 1, integer: true },
    s2Knock: { min: 0, max: 40, step: 1, integer: true },
    s2Stun: { min: 0, max: 90, step: 2, integer: true },
    s2MaxCount: { min: 1, max: 4, step: 1, integer: true },
    s2CrateDmg: { min: 0, max: 10, step: 1, integer: true },
    ultMinDist: { min: 0, max: 200, step: 5, integer: true },
    ultMaxDist: { min: 80, max: 500, step: 5, integer: true },
    ultHp: { min: 15, max: 200, step: 5, integer: true },
    ultDur: { min: 120, max: 1200, step: 30, integer: true },
    ultRange: { min: 120, max: 550, step: 10, integer: true },
    ultFireInterval: { min: 8, max: 90, step: 2, integer: true },
    ultDmg: { min: 1, max: 40, step: 1, integer: true },
    ultShotSpd: { min: 3, max: 20, step: 0.5 },
    ultShotLife: { min: 15, max: 120, step: 5, integer: true },
    ultCrateDmg: { min: 0, max: 10, step: 1, integer: true },
  },
};

export const DEFAULT_ARENA_BALANCE: ArenaBalanceConfig = {
  common: {
    hp: 100,
    atkDmg: 5,
    atkCd: 18,
    atkRange: 44,
    dodgeCd: 90,
    dodgeDur: 10,
    dodgeSpd: 8,
    dodgeInv: 14,
  },
  pack0: {
    sp: 2.9,
    s1Cd: 150,
    s1Dmg: 14,
    s1Spd: 11.5,
    s1MinFrames: 7,
    s1SpanFrames: 17,
    s1HitRadius: 24,
    s1Stun: 10,
    s2Cd: 240,
    s2Dmg: 18,
    s2Radius: 150,
    s2Knock: 15,
    s2CrateDmg: 3,
    ultDur: 36,
    ultInterval: 5,
    ultDmg: 6,
    ultRange: 150,
    ultSpdMul: 0,
    ultKnock: 3,
  },
  pack1: {
    sp: 2.5,
    s1Cd: 130,
    s1Spd: 9.5,
    s1MinFrames: 5,
    s1SpanFrames: 16,
    s2Cd: 200,
    s2Dmg: 20,
    s2Radius: 105,
    s2MinDist: 55,
    s2MaxDist: 280,
    s2Knock: 12,
    s2CrateDmg: 3,
    ultDur: 24,
    ultInterval: 4,
    ultDmg: 7,
    ultRange: 700,
    ultWidth: 50,
    ultSpdMul: 0,
    ultKnock: 2,
  },
  pack2: {
    sp: 2.3,
    s1Cd: 170,
    s1Dmg: 12,
    s1Spd: 5.8,
    s1Radius: 19,
    s1Life: 105,
    s1DotTicks: 180,
    s2Cd: 190,
    s2Dmg: 13,
    s2Radius: 200,
    s2Knock: 24,
    s2Stun: 12,
    s2CrateDmg: 2,
    ultDarkTicks: 300,
  },
  pack3: {
    sp: 2.6,
    s1Cd: 260,
    s1Dur: 180,
    s1SpdMul: 1.15,
    s1ExitDmg: 16,
    s1ExitRadius: 76,
    s1ExitKnock: 10,
    s1ExitStun: 8,
    s1ExitCrateDmg: 2,
    s2Cd: 200,
    s2Dmg: 28,
    s2Radius: 90,
    s2Offset: 52,
    s2Knock: 14,
    s2Stun: 12,
    s2CrateDmg: 4,
    ultDur: 150,
    ultInterval: 10,
    ultDmg: 8,
    ultRadius: 38,
    ultSpdMul: 1.2,
    ultKnock: 5,
    ultCrateDmg: 2,
  },
  pack4: {
    sp: 2.6,
    s1Cd: 210,
    s1Dur: 360,
    s1FireInterval: 30,
    s1OrbitRadius: 44,
    s1OrbitSpd: 0.075,
    s1OrbitDmg: 8,
    s1OrbitKnock: 7,
    s1OrbitHitCd: 24,
    s1ShotDmg: 14,
    s1ShotSpd: 8.5,
    s1ShotRadius: 11,
    s1ShotLife: 75,
    s1ShotKnock: 8,
    s1CrateDmg: 2,
    s2Cd: 200,
    s2Dur: 180,
    s2SpdMul: 1.65,
    ultMinDist: 40,
    ultMaxDist: 260,
    ultDur: 240,
    ultInterval: 15,
    ultDmg: 9,
    ultPullRadius: 220,
    ultPullForce: 2.2,
    ultCoreRadius: 34,
    ultCrateDmg: 1,
  },
  pack5: {
    sp: 2.65,
    s1Cd: 135,
    s1Dmg: 16,
    s1Range: 340,
    s1Width: 26,
    s1ChainRange: 260,
    s1ChainDmg: 12,
    s1CrateDmg: 2,
    s2Cd: 0,
    s2SpdMul: 1.55,
    s2Drain: 0.95,
    s2Regen: 0.32,
    s2KillGain: 60,
    ultDur: 360,
    ultS1RangeMul: 1.45,
    ultS1WidthMul: 1.75,
    ultS1DmgMul: 1.2,
    ultS1CdMul: 0.35,
    ultS2SpdMul: 1.8,
  },
  pack6: {
    sp: 2.6,
    s1Cd: 105,
    s1Count: 3,
    s1Spread: 0.13,
    s1Dmg: 10,
    s1Spd: 10.5,
    s1Radius: 9,
    s1Life: 46,
    s1Knock: 6,
    s1SlowTicks: 75,
    s1SlowMul: 0.62,
    s1CrateDmg: 2,
    s2Cd: 200,
    s2Dur: 150,
    s2DmgCut: 0.55,
    s2Heal: 16,
    s2PulseDmg: 20,
    s2PulseRadius: 135,
    s2PulseKnock: 16,
    s2PulseSlowTicks: 110,
    s2PulseSlowMul: 0.52,
    s2CrateDmg: 2,
    ultMinDist: 30,
    ultMaxDist: 360,
    ultDur: 270,
    ultInterval: 15,
    ultDmg: 7,
    ultRadius: 170,
    ultSlowTicks: 60,
    ultSlowMul: 0.42,
    ultCrateDmg: 1,
  },
  pack7: {
    sp: 2.7,
    s1Cd: 78,
    s1Dmg: 19,
    s1BounceDmgBonus: 8,
    s1Spd: 11.5,
    s1Radius: 11,
    s1Life: 92,
    s1Bounces: 3,
    s1Knock: 8,
    s1CrateDmg: 2,
    s2Cd: 135,
    s2Offset: 76,
    s2ArmTicks: 10,
    s2Dur: 900,
    s2TrigRadius: 46,
    s2BlastRadius: 118,
    s2Dmg: 28,
    s2Knock: 14,
    s2Stun: 42,
    s2MaxCount: 3,
    s2CrateDmg: 3,
    ultMinDist: 30,
    ultMaxDist: 300,
    ultHp: 90,
    ultDur: 600,
    ultRange: 360,
    ultFireInterval: 16,
    ultDmg: 11,
    ultShotSpd: 12.5,
    ultShotLife: 48,
    ultCrateDmg: 2,
  },
  disabledPacks: [],
};

function clampVal(raw: unknown, fallback: number, r: BalanceRange): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(r.min, Math.min(r.max, n));
}

function sanitizeSection<T extends object>(
  rawSection: unknown,
  defSection: T,
  limits: Record<keyof T, BalanceRange>
): T {
  const src =
    rawSection && typeof rawSection === 'object'
      ? (rawSection as Record<string, unknown>)
      : {};
  const out: Record<string, number> = {};
  for (const key of Object.keys(defSection) as Array<keyof T>) {
    out[key as string] = clampVal(
      src[key as string],
      Number(defSection[key]),
      limits[key]
    );
  }
  return out as T;
}

export function sanitizeArenaBalance(raw: unknown): ArenaBalanceConfig {
  const src =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const common = sanitizeSection(
    src.common,
    DEFAULT_ARENA_BALANCE.common,
    ARENA_BALANCE_LIMITS.common
  );
  const pack0 = sanitizeSection(
    src.pack0,
    DEFAULT_ARENA_BALANCE.pack0,
    ARENA_BALANCE_LIMITS.pack0
  );
  const pack1 = sanitizeSection(
    src.pack1,
    DEFAULT_ARENA_BALANCE.pack1,
    ARENA_BALANCE_LIMITS.pack1
  );
  if (pack1.s2MaxDist < pack1.s2MinDist + 20) {
    pack1.s2MaxDist = Math.min(
      ARENA_BALANCE_LIMITS.pack1.s2MaxDist.max,
      pack1.s2MinDist + 20
    );
  }
  const pack2 = sanitizeSection(
    src.pack2,
    DEFAULT_ARENA_BALANCE.pack2,
    ARENA_BALANCE_LIMITS.pack2
  );
  const pack3 = sanitizeSection(
    src.pack3,
    DEFAULT_ARENA_BALANCE.pack3,
    ARENA_BALANCE_LIMITS.pack3
  );
  const pack4 = sanitizeSection(
    src.pack4,
    DEFAULT_ARENA_BALANCE.pack4,
    ARENA_BALANCE_LIMITS.pack4
  );
  if (pack4.ultMaxDist < pack4.ultMinDist + 20) {
    pack4.ultMaxDist = Math.min(
      ARENA_BALANCE_LIMITS.pack4.ultMaxDist.max,
      pack4.ultMinDist + 20
    );
  }
  const pack5 = sanitizeSection(
    src.pack5,
    DEFAULT_ARENA_BALANCE.pack5,
    ARENA_BALANCE_LIMITS.pack5
  );
  const pack6 = sanitizeSection(
    src.pack6,
    DEFAULT_ARENA_BALANCE.pack6,
    ARENA_BALANCE_LIMITS.pack6
  );
  if (pack6.ultMaxDist < pack6.ultMinDist + 20) {
    pack6.ultMaxDist = Math.min(
      ARENA_BALANCE_LIMITS.pack6.ultMaxDist.max,
      pack6.ultMinDist + 20
    );
  }
  const pack7 = sanitizeSection(
    src.pack7,
    DEFAULT_ARENA_BALANCE.pack7,
    ARENA_BALANCE_LIMITS.pack7
  );
  if (pack7.ultMaxDist < pack7.ultMinDist + 20) {
    pack7.ultMaxDist = Math.min(
      ARENA_BALANCE_LIMITS.pack7.ultMaxDist.max,
      pack7.ultMinDist + 20
    );
  }
  const rawDisabled = Array.isArray(src.disabledPacks) ? src.disabledPacks : [];
  const disabledSet = new Set<number>();
  for (const item of rawDisabled) {
    const n = typeof item === 'number' ? item : Number(item);
    if (Number.isInteger(n) && n >= 0 && n <= 7) {
      disabledSet.add(n);
    }
  }
  // Never allow locking out all 8 characters at once.
  if (disabledSet.size >= 8) {
    disabledSet.delete(0);
  }
  const disabledPacks = Array.from(disabledSet).sort((a, b) => a - b);
  return { common, pack0, pack1, pack2, pack3, pack4, pack5, pack6, pack7, disabledPacks };
}

export function isPackDisabled(bal: ArenaBalanceConfig | undefined | null, packId: number): boolean {
  if (!bal || !Array.isArray(bal.disabledPacks)) return false;
  return bal.disabledPacks.includes(packId);
}

export function getFirstEnabledPack(
  bal: ArenaBalanceConfig | undefined | null,
  totalPacks = 8
): number {
  for (let i = 0; i < totalPacks; i++) {
    if (!isPackDisabled(bal, i)) return i;
  }
  return 0;
}

export function cloneArenaBalance(bal?: ArenaBalanceConfig | null): ArenaBalanceConfig {
  return sanitizeArenaBalance(bal ?? DEFAULT_ARENA_BALANCE);
}
