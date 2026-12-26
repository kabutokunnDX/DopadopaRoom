import { useEffect, useState } from 'react';
import { X, RotateCcw } from 'lucide-react';
import {
  ACTION_NAMES,
  PRESETS,
  cloneDefaults,
  formatKeyCode,
  type ActionKey,
  type GameSettings,
  type QualityPreset,
} from '../game/settings';

interface SettingsDrawerProps {
  open: boolean;
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
  onEditLayout: () => void;
}

export function SettingsDrawer({
  open,
  settings,
  onChange,
  onClose,
  onEditLayout,
}: SettingsDrawerProps) {
  const [rebinding, setRebinding] = useState<ActionKey | null>(null);

  useEffect(() => {
    if (!rebinding) return;
    const capture = (e: KeyboardEvent | MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const code = e instanceof KeyboardEvent ? e.code : `Mouse${e.button}`;
      onChange({
        ...settings,
        keys: { ...settings.keys, [rebinding]: code },
      });
      setRebinding(null);
    };
    window.addEventListener('keydown', capture, true);
    const timer = window.setTimeout(() => {
      window.addEventListener('mousedown', capture, true);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', capture, true);
      window.removeEventListener('mousedown', capture, true);
    };
  }, [rebinding, settings, onChange]);

  if (!open) return null;

  const update = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    onChange({ ...settings, [key]: value });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex"
      role="dialog"
      aria-modal="true"
      aria-label="設定"
      style={{ backgroundColor: 'rgba(10, 14, 13, 0.55)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !rebinding) onClose();
      }}
    >
      <div
        className="relative h-full w-full max-w-[440px] overflow-y-auto px-6 pb-10 pt-5 text-[#efe3c8] shadow-2xl"
        style={{
          backgroundColor: 'rgba(24, 31, 30, 0.97)',
          borderRight: '1px solid rgba(239, 227, 200, 0.16)',
          touchAction: 'pan-y',
        }}
      >
        <div className="mb-5 flex items-center justify-between border-b border-[#efe3c8]/15 pb-3">
          <h2 className="text-2xl font-bold tracking-wide text-[#e8a33d]">設定</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="設定を閉じる"
            className="flex h-10 w-10 items-center justify-center rounded border border-[#efe3c8]/20 bg-[#283331] text-[#efe3c8] transition-colors hover:bg-[#34423f] focus-visible:outline-2 focus-visible:outline-[#e8a33d]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* グラフィック */}
        <section className="mb-6">
          <h3 className="mb-2 text-lg font-bold text-[#e8a33d]">グラフィック</h3>
          <SettingRow label="画質プリセット">
            <select
              aria-label="画質プリセット"
              value={settings.preset}
              onChange={(e) => {
                const preset = e.target.value as QualityPreset;
                onChange({ ...settings, ...PRESETS[preset], preset });
              }}
              className="rounded border border-[#efe3c8]/25 bg-[#283331] px-3 py-1.5 text-sm text-[#efe3c8]"
            >
              <option value="low">低</option>
              <option value="medium">中</option>
              <option value="high">高</option>
              <option value="ultra">最高</option>
            </select>
          </SettingRow>

          <RangeRow
            label="解像度"
            value={settings.scale}
            display={`${Math.round(settings.scale * 100)}%`}
            min={0.5}
            max={1.5}
            step={0.05}
            onChange={(v) => update('scale', v)}
          />

          <SettingRow label="影の品質">
            <select
              aria-label="影の品質"
              value={String(settings.shadow)}
              onChange={(e) => update('shadow', Number(e.target.value))}
              className="rounded border border-[#efe3c8]/25 bg-[#283331] px-3 py-1.5 text-sm text-[#efe3c8]"
            >
              <option value="0">なし</option>
              <option value="1024">標準</option>
              <option value="2048">高</option>
              <option value="4096">最高</option>
            </select>
          </SettingRow>

          <SettingRow label="ブルーム">
            <select
              aria-label="ブルーム"
              value={String(settings.bloom)}
              onChange={(e) => update('bloom', e.target.value === 'true')}
              className="rounded border border-[#efe3c8]/25 bg-[#283331] px-3 py-1.5 text-sm text-[#efe3c8]"
            >
              <option value="true">オン</option>
              <option value="false">オフ</option>
            </select>
          </SettingRow>

          <RangeRow
            label="視野角"
            value={settings.fov}
            display={`${Math.round(settings.fov)}°`}
            min={60}
            max={100}
            step={1}
            onChange={(v) => update('fov', v)}
          />

          <RangeRow
            label="画面揺れの強さ"
            value={settings.shake}
            display={settings.shake.toFixed(1)}
            min={0}
            max={2}
            step={0.1}
            onChange={(v) => update('shake', v)}
          />

          <SettingRow label="ときどき起こる地響き">
            <select
              aria-label="ときどき起こる地響き"
              value={String(settings.quake)}
              onChange={(e) => update('quake', e.target.value === 'true')}
              className="rounded border border-[#efe3c8]/25 bg-[#283331] px-3 py-1.5 text-sm text-[#efe3c8]"
            >
              <option value="true">オン</option>
              <option value="false">オフ</option>
            </select>
          </SettingRow>
        </section>

        {/* 試合ルール */}
        <section className="mb-6">
          <h3 className="mb-2 text-lg font-bold text-[#e8a33d]">試合ルール</h3>
          <SettingRow label="先取ラウンド数">
            <select
              aria-label="先取ラウンド数"
              value={String(settings.roundsToWin)}
              onChange={(e) => update('roundsToWin', Number(e.target.value))}
              className="rounded border border-[#efe3c8]/25 bg-[#283331] px-3 py-1.5 text-sm text-[#efe3c8]"
            >
              <option value="3">3 ラウンド先取</option>
              <option value="5">5 ラウンド先取</option>
              <option value="7">7 ラウンド先取</option>
            </select>
          </SettingRow>
          <SettingRow label="クロスヘア色">
            <select
              aria-label="クロスヘア色"
              value={settings.crosshairColor}
              onChange={(e) => update('crosshairColor', e.target.value)}
              className="rounded border border-[#efe3c8]/25 bg-[#283331] px-3 py-1.5 text-sm text-[#efe3c8]"
            >
              <option value="#92f28a">グリーン</option>
              <option value="#efe3c8">ホワイト</option>
              <option value="#e8a33d">アンバー</option>
              <option value="#6ce5f0">シアン</option>
            </select>
          </SettingRow>
        </section>

        {/* 操作 */}
        <section className="mb-6">
          <h3 className="mb-2 text-lg font-bold text-[#e8a33d]">操作・サウンド</h3>
          <RangeRow
            label="マウス感度"
            value={settings.sens}
            display={settings.sens.toFixed(1)}
            min={0.2}
            max={3}
            step={0.1}
            onChange={(v) => update('sens', v)}
          />
          <RangeRow
            label="ADS 感度倍率"
            value={settings.adsSens}
            display={`${Math.round(settings.adsSens * 100)}%`}
            min={0.3}
            max={1}
            step={0.05}
            onChange={(v) => update('adsSens', v)}
          />
          <SettingRow label="ADS 操作方式">
            <select
              aria-label="ADS 操作方式"
              value={String(settings.adsToggle)}
              onChange={(e) => update('adsToggle', e.target.value === 'true')}
              className="rounded border border-[#efe3c8]/25 bg-[#283331] px-3 py-1.5 text-sm text-[#efe3c8]"
            >
              <option value="false">長押し（ホールド）</option>
              <option value="true">切替（トグル）</option>
            </select>
          </SettingRow>
          <RangeRow
            label="タッチ感度"
            value={settings.touchSens}
            display={settings.touchSens.toFixed(1)}
            min={0.2}
            max={3}
            step={0.1}
            onChange={(v) => update('touchSens', v)}
          />
          <RangeRow
            label="ボタンの大きさ"
            value={settings.btnScale}
            display={`${Math.round(settings.btnScale * 100)}%`}
            min={0.6}
            max={1.6}
            step={0.05}
            onChange={(v) => update('btnScale', v)}
          />
          <RangeRow
            label="ボタンの濃さ"
            value={settings.btnAlpha}
            display={`${Math.round(settings.btnAlpha * 100)}%`}
            min={0.2}
            max={1}
            step={0.05}
            onChange={(v) => update('btnAlpha', v)}
          />
          <RangeRow
            label="音量"
            value={settings.volume}
            display={`${Math.round(settings.volume * 100)}%`}
            min={0}
            max={1}
            step={0.05}
            onChange={(v) => update('volume', v)}
          />
          <SettingRow label="タッチボタンの位置">
            <button
              type="button"
              onClick={onEditLayout}
              className="whitespace-nowrap rounded border border-[#efe3c8]/25 bg-[#283331] px-3 py-1.5 text-sm font-bold text-[#efe3c8] transition-colors hover:bg-[#34423f]"
            >
              ドラッグで変更
            </button>
          </SettingRow>
        </section>

        {/* キー配置 */}
        <section className="mb-6">
          <h3 className="mb-2 text-lg font-bold text-[#e8a33d]">キー配置</h3>
          {(Object.keys(ACTION_NAMES) as ActionKey[]).map((key) => {
            const active = rebinding === key;
            return (
              <SettingRow key={key} label={ACTION_NAMES[key]}>
                <button
                  type="button"
                  onClick={() => setRebinding(active ? null : key)}
                  className={`min-w-[108px] whitespace-nowrap rounded border px-3 py-1.5 text-sm font-bold transition-colors ${
                    active
                      ? 'border-[#e8a33d] bg-[#e8a33d] text-[#181f1e]'
                      : 'border-[#efe3c8]/25 bg-[#283331] text-[#efe3c8] hover:bg-[#34423f]'
                  }`}
                >
                  {active ? 'キーを押す...' : formatKeyCode(settings.keys[key])}
                </button>
              </SettingRow>
            );
          })}
        </section>

        <button
          type="button"
          onClick={() => onChange(cloneDefaults())}
          className="flex w-full items-center justify-center gap-2 rounded border border-[#efe3c8]/25 bg-[#283331] px-4 py-2.5 text-sm font-bold text-[#efe3c8] transition-colors hover:bg-[#34423f]"
        >
          <RotateCcw className="h-4 w-4" />
          初期設定に戻す
        </button>
      </div>
    </div>
  );
}

function SettingRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-[46px] items-center justify-between gap-3 border-b border-[#efe3c8]/12 py-1">
      <span className="text-[15px] text-[#efe3c8]">{label}</span>
      {children}
    </div>
  );
}

function RangeRow({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <SettingRow label={label}>
      <div className="flex items-center gap-2.5">
        <span className="w-11 text-right text-xs text-[#c9bca0] tabular-nums">{display}</span>
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="fps-range h-6 w-32 cursor-pointer"
        />
      </div>
    </SettingRow>
  );
}
