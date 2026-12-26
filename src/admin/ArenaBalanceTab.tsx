import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, RefreshCw, RotateCcw, Save, Sliders } from 'lucide-react';
import {
  ARENA_BALANCE_LIMITS,
  DEFAULT_ARENA_BALANCE,
  type ArenaBalanceConfig,
  type BalanceRange,
} from '../games/brawl-arena-online/shared/balance';
import { PACKS } from '../games/brawl-arena-online/shared/sim';

interface ArenaBalanceTabProps {
  draft: ArenaBalanceConfig;
  savedConfig: ArenaBalanceConfig;
  updatedAtMs: number;
  updatedBy: string;
  busy: boolean;
  notice: string | null;
  onChange: (next: ArenaBalanceConfig) => void;
  onSave: () => void;
  onResetDefaults: () => void;
  onReloadFromDb: () => void;
}

type SectionKey = Exclude<keyof ArenaBalanceConfig, 'disabledPacks'>;

interface FieldMeta {
  key: string;
  label: string;
  unit?: string;
}

const SECTION_META: Array<{
  id: SectionKey;
  title: string;
  subtitle: string;
  fields: FieldMeta[];
}> = [
  {
    id: 'common',
    title: '共通ステータス・基礎アクション',
    subtitle: '全ファイター共通のHP・通常攻撃・回避設定',
    fields: [
      { key: 'hp', label: '基礎HP' },
      { key: 'atkDmg', label: '通常攻撃ダメージ' },
      { key: 'atkCd', label: '通常攻撃クールダウン', unit: 'F' },
      { key: 'atkRange', label: '通常攻撃リーチ', unit: 'px' },
      { key: 'dodgeCd', label: '回避クールダウン', unit: 'F' },
      { key: 'dodgeDur', label: '回避移動フレーム', unit: 'F' },
      { key: 'dodgeSpd', label: '回避速度' },
      { key: 'dodgeInv', label: '回避無敵フレーム', unit: 'F' },
    ],
  },
  {
    id: 'pack0',
    title: 'ブレイザー（紅蓮拳士）',
    subtitle: '近接・突進・爆発・連打パンチ',
    fields: [
      { key: 'sp', label: '移動速度' },
      { key: 's1Cd', label: 'S1 突進 CD', unit: 'F' },
      { key: 's1Dmg', label: 'S1 ダメージ' },
      { key: 's1Spd', label: 'S1 突進速度' },
      { key: 's1MinFrames', label: 'S1 最短フレーム', unit: 'F' },
      { key: 's1SpanFrames', label: 'S1 可変幅フレーム', unit: 'F' },
      { key: 's1HitRadius', label: 'S1 当たり判定半径', unit: 'px' },
      { key: 's1Stun', label: 'S1 スタン時間', unit: 'F' },
      { key: 's2Cd', label: 'S2 爆発 CD', unit: 'F' },
      { key: 's2Dmg', label: 'S2 ダメージ' },
      { key: 's2Radius', label: 'S2 爆発半径', unit: 'px' },
      { key: 's2Knock', label: 'S2 ノックバック' },
      { key: 's2CrateDmg', label: 'S2 木箱ダメージ' },
      { key: 'ultDur', label: 'ULT 持続フレーム', unit: 'F' },
      { key: 'ultInterval', label: 'ULT ヒット間隔', unit: 'F' },
      { key: 'ultDmg', label: 'ULT 1ヒットダメージ' },
      { key: 'ultRange', label: 'ULT 射程', unit: 'px' },
      { key: 'ultSpdMul', label: 'ULT 中移動倍率' },
      { key: 'ultKnock', label: 'ULT ノックバック' },
    ],
  },
  {
    id: 'pack1',
    title: 'サイファー（蒼穹射手）',
    subtitle: '機動・ステップ・爆弾投擲・貫通ビーム',
    fields: [
      { key: 'sp', label: '移動速度' },
      { key: 's1Cd', label: 'S1 ステップ CD', unit: 'F' },
      { key: 's1Spd', label: 'S1 ステップ速度' },
      { key: 's1MinFrames', label: 'S1 最短フレーム', unit: 'F' },
      { key: 's1SpanFrames', label: 'S1 可変幅フレーム', unit: 'F' },
      { key: 's2Cd', label: 'S2 爆弾 CD', unit: 'F' },
      { key: 's2Dmg', label: 'S2 爆弾ダメージ' },
      { key: 's2Radius', label: 'S2 爆発半径', unit: 'px' },
      { key: 's2MinDist', label: 'S2 最短投擲距離', unit: 'px' },
      { key: 's2MaxDist', label: 'S2 最大投擲距離', unit: 'px' },
      { key: 's2Knock', label: 'S2 ノックバック' },
      { key: 's2CrateDmg', label: 'S2 木箱ダメージ' },
      { key: 'ultDur', label: 'ULT 照射時間', unit: 'F' },
      { key: 'ultInterval', label: 'ULT ヒット間隔', unit: 'F' },
      { key: 'ultDmg', label: 'ULT 1ヒットダメージ' },
      { key: 'ultRange', label: 'ULT ビーム長さ', unit: 'px' },
      { key: 'ultWidth', label: 'ULT ビーム幅', unit: 'px' },
      { key: 'ultSpdMul', label: 'ULT 中移動倍率' },
      { key: 'ultKnock', label: 'ULT ノックバック' },
    ],
  },
  {
    id: 'pack2',
    title: 'ヴェール（紫苑魔導士）',
    subtitle: '遠距離魔法・大毒弾・烈風波・暗闇',
    fields: [
      { key: 'sp', label: '移動速度' },
      { key: 's1Cd', label: 'S1 大毒弾 CD', unit: 'F' },
      { key: 's1Dmg', label: 'S1 着弾ダメージ' },
      { key: 's1Spd', label: 'S1 弾速' },
      { key: 's1Radius', label: 'S1 弾半径', unit: 'px' },
      { key: 's1Life', label: 'S1 飛翔寿命', unit: 'F' },
      { key: 's1DotTicks', label: 'S1 毒継続時間', unit: 'F' },
      { key: 's2Cd', label: 'S2 烈風波 CD', unit: 'F' },
      { key: 's2Dmg', label: 'S2 ダメージ' },
      { key: 's2Radius', label: 'S2 範囲半径', unit: 'px' },
      { key: 's2Knock', label: 'S2 ノックバック' },
      { key: 's2Stun', label: 'S2 スタン時間', unit: 'F' },
      { key: 's2CrateDmg', label: 'S2 木箱ダメージ' },
      { key: 'ultDarkTicks', label: 'ULT 暗闇持続', unit: 'F' },
    ],
  },
  {
    id: 'pack3',
    title: 'バロウ（大地穿孔士）',
    subtitle: '潜伏・スタンプ・ドリル回転',
    fields: [
      { key: 'sp', label: '移動速度' },
      { key: 's1Cd', label: 'S1 潜伏 CD', unit: 'F' },
      { key: 's1Dur', label: 'S1 潜伏持続', unit: 'F' },
      { key: 's1SpdMul', label: 'S1 潜伏速度倍率' },
      { key: 's1ExitDmg', label: 'S1 出現ダメージ' },
      { key: 's1ExitRadius', label: 'S1 出現範囲半径', unit: 'px' },
      { key: 's1ExitKnock', label: 'S1 出現ノックバック' },
      { key: 's1ExitStun', label: 'S1 出現スタン', unit: 'F' },
      { key: 's1ExitCrateDmg', label: 'S1 出現木箱ダメ' },
      { key: 's2Cd', label: 'S2 スタンプ CD', unit: 'F' },
      { key: 's2Dmg', label: 'S2 ダメージ' },
      { key: 's2Radius', label: 'S2 範囲半径', unit: 'px' },
      { key: 's2Offset', label: 'S2 前方オフセット', unit: 'px' },
      { key: 's2Knock', label: 'S2 ノックバック' },
      { key: 's2Stun', label: 'S2 スタン時間', unit: 'F' },
      { key: 's2CrateDmg', label: 'S2 木箱ダメージ' },
      { key: 'ultDur', label: 'ULT ドリル持続', unit: 'F' },
      { key: 'ultInterval', label: 'ULT ヒット間隔', unit: 'F' },
      { key: 'ultDmg', label: 'ULT ダメージ' },
      { key: 'ultRadius', label: 'ULT 判定半径', unit: 'px' },
      { key: 'ultSpdMul', label: 'ULT 速度倍率' },
      { key: 'ultKnock', label: 'ULT ノックバック' },
      { key: 'ultCrateDmg', label: 'ULT 木箱ダメージ' },
    ],
  },
  {
    id: 'pack4',
    title: 'エクリプス（星蝕観測者）',
    subtitle: '黒ベース・衛星(壁貫通)・スイングバイ・ブラックホール',
    fields: [
      { key: 'sp', label: '移動速度' },
      { key: 's1Cd', label: 'S1 衛星 CD', unit: 'F' },
      { key: 's1Dur', label: 'S1 衛星回転持続', unit: 'F' },
      { key: 's1FireInterval', label: 'S1 発射インターバル', unit: 'F' },
      { key: 's1OrbitRadius', label: 'S1 公転半径', unit: 'px' },
      { key: 's1OrbitSpd', label: 'S1 公転角速度', unit: 'rad/F' },
      { key: 's1OrbitDmg', label: 'S1 回転接触ダメージ' },
      { key: 's1OrbitKnock', label: 'S1 回転ノックバック' },
      { key: 's1OrbitHitCd', label: 'S1 回転連続ヒット間隔', unit: 'F' },
      { key: 's1ShotDmg', label: 'S1 発射ダメージ' },
      { key: 's1ShotSpd', label: 'S1 発射弾速' },
      { key: 's1ShotRadius', label: 'S1 衛星判定半径', unit: 'px' },
      { key: 's1ShotLife', label: 'S1 発射飛翔寿命', unit: 'F' },
      { key: 's1ShotKnock', label: 'S1 発射ノックバック' },
      { key: 's1CrateDmg', label: 'S1 木箱ダメージ' },
      { key: 's2Cd', label: 'S2 スイングバイ CD', unit: 'F' },
      { key: 's2Dur', label: 'S2 加速持続時間', unit: 'F' },
      { key: 's2SpdMul', label: 'S2 移動速度倍率' },
      { key: 'ultMinDist', label: 'ULT 最短設置距離', unit: 'px' },
      { key: 'ultMaxDist', label: 'ULT 最大設置距離', unit: 'px' },
      { key: 'ultDur', label: 'ULT 持続フレーム', unit: 'F' },
      { key: 'ultInterval', label: 'ULT 縁ダメージ間隔', unit: 'F' },
      { key: 'ultDmg', label: 'ULT 縁ダメージ' },
      { key: 'ultPullRadius', label: 'ULT 吸引範囲半径', unit: 'px' },
      { key: 'ultPullForce', label: 'ULT 吸引力' },
      { key: 'ultCoreRadius', label: 'ULT 中心の黒い縁半径', unit: 'px' },
      { key: 'ultCrateDmg', label: 'ULT 木箱ダメージ' },
    ],
  },
  {
    id: 'pack5',
    title: 'ボルト（雷撃術士）',
    subtitle: '黄色ベース・ElectricChain(ULT中壁貫通/連鎖)・Discharge(電気ゲージ)・OverVoltage',
    fields: [
      { key: 'sp', label: '移動速度' },
      { key: 's1Cd', label: 'S1 EC クールダウン', unit: 'F' },
      { key: 's1Dmg', label: 'S1 EC ダメージ' },
      { key: 's1Range', label: 'S1 EC 射程', unit: 'px' },
      { key: 's1Width', label: 'S1 EC 判定幅', unit: 'px' },
      { key: 's1ChainRange', label: 'S1 EC 連鎖距離(2v2)', unit: 'px' },
      { key: 's1ChainDmg', label: 'S1 EC 連鎖ダメージ' },
      { key: 's1CrateDmg', label: 'S1 EC 木箱ダメージ' },
      { key: 's2Cd', label: 'S2 DC クールダウン', unit: 'F' },
      { key: 's2SpdMul', label: 'S2 DC 移動速度倍率' },
      { key: 's2Drain', label: 'S2 DC 毎F消費量' },
      { key: 's2Regen', label: 'S2 DC 毎F回復量' },
      { key: 's2KillGain', label: 'S2 DC キル回復量(2v2)' },
      { key: 'ultDur', label: 'ULT OV 持続時間', unit: 'F' },
      { key: 'ultS1RangeMul', label: 'ULT S1 射程倍率' },
      { key: 'ultS1WidthMul', label: 'ULT S1 範囲幅倍率' },
      { key: 'ultS1DmgMul', label: 'ULT S1 ダメージ倍率' },
      { key: 'ultS1CdMul', label: 'ULT S1 CT倍率' },
      { key: 'ultS2SpdMul', label: 'ULT S2 移動速度倍率' },
    ],
  },
  {
    id: 'pack6',
    title: 'グラシア（氷晶騎士）',
    subtitle: '水色ベース・氷槍連射(扇状鈍足)・氷盾(軽減/回復/爆破)・ブリザード',
    fields: [
      { key: 'sp', label: '移動速度' },
      { key: 's1Cd', label: 'S1 氷槍連射 CD', unit: 'F' },
      { key: 's1Count', label: 'S1 発射本数' },
      { key: 's1Spread', label: 'S1 拡散角度', unit: 'rad' },
      { key: 's1Dmg', label: 'S1 1本ダメージ' },
      { key: 's1Spd', label: 'S1 弾速' },
      { key: 's1Radius', label: 'S1 判定半径', unit: 'px' },
      { key: 's1Life', label: 'S1 飛翔寿命', unit: 'F' },
      { key: 's1Knock', label: 'S1 ノックバック' },
      { key: 's1SlowTicks', label: 'S1 鈍足時間', unit: 'F' },
      { key: 's1SlowMul', label: 'S1 鈍足倍率' },
      { key: 's1CrateDmg', label: 'S1 木箱ダメージ' },
      { key: 's2Cd', label: 'S2 氷盾 CD', unit: 'F' },
      { key: 's2Dur', label: 'S2 氷盾持続', unit: 'F' },
      { key: 's2DmgCut', label: 'S2 被ダメ軽減率' },
      { key: 's2Heal', label: 'S2 展開時回復量' },
      { key: 's2PulseDmg', label: 'S2 爆破ダメージ' },
      { key: 's2PulseRadius', label: 'S2 爆破半径', unit: 'px' },
      { key: 's2PulseKnock', label: 'S2 爆破ノックバック' },
      { key: 's2PulseSlowTicks', label: 'S2 爆破鈍足時間', unit: 'F' },
      { key: 's2PulseSlowMul', label: 'S2 爆破鈍足倍率' },
      { key: 's2CrateDmg', label: 'S2 木箱ダメージ' },
      { key: 'ultMinDist', label: 'ULT 最短設置距離', unit: 'px' },
      { key: 'ultMaxDist', label: 'ULT 最大設置距離', unit: 'px' },
      { key: 'ultDur', label: 'ULT 持続フレーム', unit: 'F' },
      { key: 'ultInterval', label: 'ULT ヒット間隔', unit: 'F' },
      { key: 'ultDmg', label: 'ULT 1ヒットダメージ' },
      { key: 'ultRadius', label: 'ULT 吹雪半径', unit: 'px' },
      { key: 'ultSlowTicks', label: 'ULT 鈍足時間', unit: 'F' },
      { key: 'ultSlowMul', label: 'ULT 鈍足倍率' },
      { key: 'ultCrateDmg', label: 'ULT 木箱ダメージ' },
    ],
  },
  {
    id: 'pack7',
    title: 'クロック（翠械工匠）',
    subtitle: '翠緑ベース・リコシェット(壁反射強化)・地雷トラップ(気絶)・オートタレット',
    fields: [
      { key: 'sp', label: '移動速度' },
      { key: 's1Cd', label: 'S1 リコシェット CD', unit: 'F' },
      { key: 's1Dmg', label: 'S1 初期ダメージ' },
      { key: 's1BounceDmgBonus', label: 'S1 反射ごと威力増加' },
      { key: 's1Spd', label: 'S1 弾速' },
      { key: 's1Radius', label: 'S1 判定半径', unit: 'px' },
      { key: 's1Life', label: 'S1 飛翔寿命', unit: 'F' },
      { key: 's1Bounces', label: 'S1 最大反射回数' },
      { key: 's1Knock', label: 'S1 ノックバック' },
      { key: 's1CrateDmg', label: 'S1 木箱ダメージ' },
      { key: 's2Cd', label: 'S2 地雷 CD', unit: 'F' },
      { key: 's2Offset', label: 'S2 設置距離', unit: 'px' },
      { key: 's2ArmTicks', label: 'S2 起動時間', unit: 'F' },
      { key: 's2Dur', label: 'S2 持続時間', unit: 'F' },
      { key: 's2TrigRadius', label: 'S2 反応半径', unit: 'px' },
      { key: 's2BlastRadius', label: 'S2 爆発半径', unit: 'px' },
      { key: 's2Dmg', label: 'S2 爆発ダメージ' },
      { key: 's2Knock', label: 'S2 ノックバック' },
      { key: 's2Stun', label: 'S2 気絶時間', unit: 'F' },
      { key: 's2MaxCount', label: 'S2 最大同時設置数' },
      { key: 's2CrateDmg', label: 'S2 木箱ダメージ' },
      { key: 'ultMinDist', label: 'ULT 最短設置距離', unit: 'px' },
      { key: 'ultMaxDist', label: 'ULT 最大設置距離', unit: 'px' },
      { key: 'ultHp', label: 'ULT タレットHP' },
      { key: 'ultDur', label: 'ULT 持続フレーム', unit: 'F' },
      { key: 'ultRange', label: 'ULT 射程', unit: 'px' },
      { key: 'ultFireInterval', label: 'ULT 発射間隔', unit: 'F' },
      { key: 'ultDmg', label: 'ULT 弾ダメージ' },
      { key: 'ultShotSpd', label: 'ULT 弾速' },
      { key: 'ultShotLife', label: 'ULT 弾寿命', unit: 'F' },
      { key: 'ultCrateDmg', label: 'ULT 木箱ダメージ' },
    ],
  },
];

function formatTime(ms: number): string {
  if (!ms) return '未保存（初期値を使用中）';
  const d = new Date(ms);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(
    d.getDate()
  ).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function buildRawTexts(config: ArenaBalanceConfig): Record<string, string> {
  const out: Record<string, string> = {};
  for (const sec of SECTION_META) {
    const values = config[sec.id] as unknown as Record<string, number>;
    for (const f of sec.fields) {
      out[`${sec.id}.${f.key}`] = String(values[f.key] ?? 0);
    }
  }
  return out;
}

function parseRawNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-' || trimmed === '.' || trimmed === '-.') {
    return null;
  }
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export const ArenaBalanceTab: React.FC<ArenaBalanceTabProps> = ({
  draft,
  savedConfig,
  updatedAtMs,
  updatedBy,
  busy,
  notice,
  onChange,
  onSave,
  onResetDefaults,
  onReloadFromDb,
}) => {
  const [activeSection, setActiveSection] = useState<SectionKey>('common');
  const [rawTexts, setRawTexts] = useState<Record<string, string>>(() =>
    buildRawTexts(draft)
  );
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  React.useEffect(() => {
    setRawTexts((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const sec of SECTION_META) {
        const values = draft[sec.id] as unknown as Record<string, number>;
        for (const f of sec.fields) {
          const id = `${sec.id}.${f.key}`;
          if (id === focusedKey) continue;
          const draftNum = values[f.key] ?? 0;
          const prevStr = prev[id];
          const prevParsed = prevStr !== undefined ? parseRawNumber(prevStr) : null;
          if (prevParsed === null || prevParsed !== draftNum) {
            next[id] = String(draftNum);
            changed = true;
          }
        }
      }
      return changed ? next : prev;
    });
  }, [draft, focusedKey]);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(savedConfig),
    [draft, savedConfig]
  );

  const currentMeta = SECTION_META.find((s) => s.id === activeSection) ?? SECTION_META[0];
  const sectionLimits = ARENA_BALANCE_LIMITS[activeSection] as Record<string, BalanceRange>;
  const sectionDraft = draft[activeSection] as unknown as Record<string, number>;
  const sectionDefaults = DEFAULT_ARENA_BALANCE[activeSection] as unknown as Record<string, number>;
  const sectionSaved = savedConfig[activeSection] as unknown as Record<string, number>;

  const handleFieldChange = (fieldKey: string, rawVal: string) => {
    const id = `${activeSection}.${fieldKey}`;
    setValidationError(null);
    setRawTexts((prev) => ({ ...prev, [id]: rawVal }));

    const parsed = parseRawNumber(rawVal);
    if (parsed === null) return;

    onChange({
      ...draft,
      [activeSection]: {
        ...draft[activeSection],
        [fieldKey]: parsed,
      },
    });
  };

  const handleFieldBlur = (fieldKey: string) => {
    const id = `${activeSection}.${fieldKey}`;
    setFocusedKey((cur) => (cur === id ? null : cur));
    const currentRaw = rawTexts[id] ?? '';
    const parsed = parseRawNumber(currentRaw);
    if (parsed === null) {
      const fallbackVal = sectionDraft[fieldKey] ?? 0;
      setRawTexts((prev) => ({ ...prev, [id]: String(fallbackVal) }));
    }
  };

  const handleSaveClick = () => {
    const issues: string[] = [];
    for (const sec of SECTION_META) {
      const limits = ARENA_BALANCE_LIMITS[sec.id] as Record<string, BalanceRange>;
      const values = draft[sec.id] as unknown as Record<string, number>;
      for (const f of sec.fields) {
        const id = `${sec.id}.${f.key}`;
        const raw = rawTexts[id];
        const parsed = raw !== undefined ? parseRawNumber(raw) : values[f.key];
        const range = limits[f.key];
        if (parsed === null || !Number.isFinite(parsed)) {
          issues.push(`${sec.title}「${f.label}」（数値不正）`);
        } else if (range && (parsed < range.min || parsed > range.max)) {
          issues.push(`${sec.title}「${f.label}」（${range.min}–${range.max}）`);
        }
      }
    }
    if (draft.pack1.s2MaxDist < draft.pack1.s2MinDist + 20) {
      issues.push('サイファー「S2 最大投擲距離」（最短投擲距離 + 20 以上）');
    }
    if (draft.pack4.ultMaxDist < draft.pack4.ultMinDist + 20) {
      issues.push('エクリプス「ULT 最大設置距離」（最短設置距離 + 20 以上）');
    }
    if (draft.pack6.ultMaxDist < draft.pack6.ultMinDist + 20) {
      issues.push('グラシア「ULT 最大設置距離」（最短設置距離 + 20 以上）');
    }
    if (draft.pack7.ultMaxDist < draft.pack7.ultMinDist + 20) {
      issues.push('クロック「ULT 最大設置距離」（最短設置距離 + 20 以上）');
    }

    if (issues.length > 0) {
      const preview = issues.slice(0, 4).join('、');
      const more = issues.length > 4 ? ` ほか${issues.length - 4}件` : '';
      setValidationError(`範囲外または不正な数値があるため保存できません: ${preview}${more}`);
      return;
    }

    setValidationError(null);
    onSave();
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border border-zinc-800 bg-zinc-950 p-4">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Sliders className="h-4 w-4 text-amber-400" />
            <span>Brawl Arena Online バランス調整</span>
            {isDirty && (
              <span className="border border-amber-500/60 bg-amber-950/60 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                未保存の変更あり
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-zinc-400">
            最終保存: <span className="font-mono text-zinc-200">{formatTime(updatedAtMs)}</span>
            {updatedBy ? (
              <>
                {' '}
                / 更新UID: <span className="font-mono text-zinc-300">{updatedBy}</span>
              </>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setValidationError(null);
              onReloadFromDb();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:border-zinc-500 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            DBから再読込
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setValidationError(null);
              onResetDefaults();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:border-amber-500/60 hover:text-amber-200 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            初期値を読み込む
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleSaveClick}
            className="inline-flex cursor-pointer items-center gap-1.5 border border-amber-500 bg-amber-500/20 px-4 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {busy ? '保存中...' : '保存して本番反映'}
          </button>
        </div>
      </div>

      {validationError && (
        <div className="border border-rose-700/70 bg-rose-950/40 px-4 py-2.5 text-xs text-rose-200">
          {validationError}
        </div>
      )}

      {notice && (
        <div className="border border-emerald-700/60 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      <div className="border border-zinc-800 bg-zinc-950 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2.5">
          <div>
            <h3 className="text-sm font-bold text-white">キャラ公開 / 無効化（非表示）設定</h3>
            <p className="mt-0.5 text-xs text-zinc-400">
              無効化したキャラは一般プレイヤーに表示・選択されません（管理者は実験プレイのため引き続き選択可能）。
            </p>
          </div>
          <span className="font-mono text-xs text-zinc-400">
            公開中 {PACKS.length - (draft.disabledPacks?.length ?? 0)} / {PACKS.length}体
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-4">
          {PACKS.map((pk) => {
            const disabledList = draft.disabledPacks ?? [];
            const isDisabled = disabledList.includes(pk.id);
            const savedDisabled = (savedConfig.disabledPacks ?? []).includes(pk.id);
            const isDirtyFlag = isDisabled !== savedDisabled;
            const isLastEnabled = !isDisabled && disabledList.length >= PACKS.length - 1;
            const togglePack = () => {
              if (isLastEnabled) {
                setValidationError('最低1体は公開状態にする必要があります。');
                return;
              }
              setValidationError(null);
              const next = isDisabled
                ? disabledList.filter((id) => id !== pk.id)
                : [...disabledList, pk.id].sort((a, b) => a - b);
              onChange({
                ...draft,
                disabledPacks: next,
              });
            };
            return (
              <button
                key={pk.id}
                type="button"
                onClick={togglePack}
                title={
                  isLastEnabled
                    ? '最低1体は公開する必要があります'
                    : isDisabled
                      ? 'クリックして一般公開に戻す'
                      : 'クリックして無効化（非表示）にする'
                }
                className={`flex cursor-pointer flex-col items-start gap-1 border px-2.5 py-2 text-left transition ${
                  isDisabled
                    ? 'border-rose-700/70 bg-rose-950/35 text-rose-200 hover:border-rose-500'
                    : isDirtyFlag
                      ? 'border-amber-500/70 bg-amber-950/25 text-amber-100'
                      : 'border-emerald-800/60 bg-emerald-950/20 text-zinc-100 hover:border-emerald-500/60'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1">
                  <span className="truncate text-xs font-bold">{pk.title}</span>
                  {isDisabled ? (
                    <EyeOff className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                  ) : (
                    <Eye className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  )}
                </div>
                <div className="text-[10px] font-semibold">
                  {isDisabled ? (
                    <span className="text-rose-300">非表示（管理者のみ）</span>
                  ) : (
                    <span className="text-emerald-300">公開中</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {SECTION_META.map((sec) => {
          const active = sec.id === activeSection;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveSection(sec.id)}
              className={`cursor-pointer border px-3.5 py-2 text-xs font-semibold transition ${
                active
                  ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {sec.title}
            </button>
          );
        })}
      </div>

      <div className="border border-zinc-800 bg-zinc-950 p-4">
        <div className="mb-4 border-b border-zinc-800 pb-3">
          <h3 className="text-sm font-bold text-white">{currentMeta.title}</h3>
          <p className="mt-0.5 text-xs text-zinc-400">
            {currentMeta.subtitle}（1秒 = 60フレーム / F）
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {currentMeta.fields.map((field) => {
            const id = `${activeSection}.${field.key}`;
            const range = sectionLimits[field.key];
            const val = sectionDraft[field.key] ?? 0;
            const rawText = rawTexts[id] ?? String(val);
            const parsedNum = parseRawNumber(rawText);
            const displayNum = parsedNum ?? val;
            const isInvalidNum = rawText.trim() !== '' && parsedNum === null;
            const isOutOfRange =
              parsedNum !== null &&
              range !== undefined &&
              (parsedNum < range.min || parsedNum > range.max);
            const defVal = sectionDefaults[field.key] ?? 0;
            const savedVal = sectionSaved[field.key] ?? 0;
            const modifiedFromSaved = Math.abs(val - savedVal) > 1e-9;
            const modifiedFromDefault = Math.abs(val - defVal) > 1e-9;
            const borderClass =
              isInvalidNum || isOutOfRange
                ? 'border-rose-500/70 bg-rose-950/20'
                : modifiedFromSaved
                ? 'border-amber-500/60 bg-amber-950/20'
                : 'border-zinc-800 bg-black/40';
            return (
              <div key={field.key} className={`border p-3 ${borderClass}`}>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-zinc-200">
                    {field.label}
                    {field.unit ? (
                      <span className="ml-1 font-mono text-[10px] text-zinc-500">
                        ({field.unit})
                      </span>
                    ) : null}
                  </label>
                  <span
                    className={`font-mono text-[10px] ${
                      isOutOfRange ? 'text-rose-300' : 'text-zinc-500'
                    }`}
                  >
                    {range ? `${range.min}–${range.max}` : ''}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={rawText}
                    onFocus={() => setFocusedKey(id)}
                    onBlur={() => handleFieldBlur(field.key)}
                    onChange={(e) => handleFieldChange(field.key, e.target.value)}
                    className={`w-full border bg-zinc-950 px-2.5 py-1.5 font-mono text-sm text-white outline-none ${
                      isInvalidNum || isOutOfRange
                        ? 'border-rose-500 focus:border-rose-400'
                        : 'border-zinc-700 focus:border-amber-500'
                    }`}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-zinc-500">
                  <div className="flex items-center gap-1.5">
                    <span>初期値: {defVal}</span>
                    {modifiedFromDefault && (
                      <span className="text-cyan-400">調整済</span>
                    )}
                    {isInvalidNum && (
                      <span className="text-rose-300">数値を入力</span>
                    )}
                    {isOutOfRange && range && (
                      <span className="text-rose-300">
                        {range.min}〜{range.max}
                      </span>
                    )}
                  </div>
                  {field.unit === 'F' && (
                    <span className="font-mono text-zinc-400">
                      {parsedNum !== null
                        ? `= ${(displayNum / 60).toFixed(2)}秒`
                        : '—'}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
