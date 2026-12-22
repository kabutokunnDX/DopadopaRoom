import { Move, RotateCcw, X } from 'lucide-react';
import { DEFAULT_SETTINGS, PLAYER_SHIPS } from '../game/rules';
import type { AutoTrackStrength, GameSettings } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (partial: Partial<GameSettings>) => void;
  onOpenLayoutEditor?: () => void;
  onPreviewAudio?: () => void;
  onClose: () => void;
}

const TRACK_OPTIONS: { value: AutoTrackStrength; label: string }[] = [
  { value: 'off', label: 'OFF' },
  { value: 'low', label: '弱' },
  { value: 'normal', label: '標準' },
  { value: 'high', label: '強' },
];

export function SettingsModal({ settings, onChange, onOpenLayoutEditor, onPreviewAudio, onClose }: SettingsModalProps) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#040914]/75 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-label="ゲーム設定"
    >
      <div className="w-full max-w-md max-h-full overflow-y-auto overlay-scroll hud-panel hud-chamfer p-5 sm:p-6 text-slate-100">
        <div className="flex items-start justify-between gap-3 border-b border-sky-200/15 pb-3">
          <div>
            <div className="text-[10px] tracking-[0.22em] text-sky-300/80 font-tactical uppercase">
              Settings
            </div>
            <h2 className="font-tactical text-xl sm:text-2xl font-bold text-slate-50">
              設定
            </h2>
          </div>
          <button
            type="button"
            aria-label="設定を閉じる"
            onClick={onClose}
            className="w-9 h-9 hud-chamfer-sm hud-btn-ghost flex items-center justify-center text-slate-200 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm">
          {/* 使用機体選択 */}
          <div>
            <div className="text-xs text-sky-100/90 mb-1.5">出撃機体（シルエット＆性能が変化）</div>
            <div className="grid grid-cols-2 gap-1.5">
              {PLAYER_SHIPS.map((ship) => {
                const active = settings.selectedShip === ship.id;
                return (
                  <button
                    key={ship.id}
                    type="button"
                    onClick={() => onChange({ selectedShip: ship.id })}
                    className={`px-2.5 py-2 hud-chamfer-sm text-left transition-colors ${
                      active
                        ? 'border border-cyan-300 bg-cyan-950/75 text-slate-50'
                        : 'hud-btn-ghost text-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-tactical text-[11px] font-bold truncate">{ship.name}</span>
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: ship.accentHex }}
                      />
                    </div>
                    <div className="text-[10px] text-sky-200/80 mt-0.5">{ship.role}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 操作感度 */}
          <div>
            <div className="flex items-center justify-between text-xs text-sky-100/90 mb-1.5">
              <span>操作感度</span>
              <span className="font-tactical text-amber-300">{settings.sensitivity.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={0.4}
              max={1.8}
              step={0.1}
              value={settings.sensitivity}
              onChange={(e) => onChange({ sensitivity: parseFloat(e.target.value) })}
              className="w-full accent-sky-400 cursor-pointer"
            />
          </div>

          {/* 自動追尾強度 */}
          <div>
            <div className="text-xs text-sky-100/90 mb-1.5">自動追尾の強さ</div>
            <div className="grid grid-cols-4 gap-1.5">
              {TRACK_OPTIONS.map((opt) => {
                const active = settings.autoTrackStrength === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChange({ autoTrackStrength: opt.value })}
                    className={`py-2 hud-chamfer-sm text-xs font-medium tracking-wide transition-colors ${
                      active
                        ? 'bg-cyan-400 text-slate-950 font-bold'
                        : 'hud-btn-ghost text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 画質モード */}
          <div>
            <div className="text-xs text-sky-100/90 mb-1.5">描画品質</div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onChange({ quality: 'high' })}
                className={`py-2 hud-chamfer-sm text-xs font-medium ${
                  settings.quality === 'high'
                    ? 'bg-amber-400 text-slate-950 font-bold'
                    : 'hud-btn-ghost text-slate-200'
                }`}
              >
                標準（高画質）
              </button>
              <button
                type="button"
                onClick={() => onChange({ quality: 'low' })}
                className={`py-2 hud-chamfer-sm text-xs font-medium ${
                  settings.quality === 'low'
                    ? 'bg-amber-400 text-slate-950 font-bold'
                    : 'hud-btn-ghost text-slate-200'
                }`}
              >
                軽量（省電力）
              </button>
            </div>
          </div>

          {/* 効果音音量 */}
          <div>
            <div className="flex items-center justify-between text-xs text-sky-100/90 mb-1.5">
              <span>効果音音量</span>
              <span className="font-tactical text-sky-200">
                {Math.round(settings.sfxVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => onChange({ sfxVolume: parseFloat(e.target.value) })}
              onPointerUp={() => onPreviewAudio?.()}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>

          {/* Toggles */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onChange({ invertPitch: !settings.invertPitch })}
              className={`px-3 py-2.5 hud-chamfer-sm text-xs text-left flex items-center justify-between gap-2 ${
                settings.invertPitch
                  ? 'border border-cyan-300/70 bg-cyan-950/60 text-cyan-200'
                  : 'hud-btn-ghost text-slate-300'
              }`}
            >
              <span>上下反転</span>
              <span className="font-tactical font-bold">{settings.invertPitch ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => onChange({ mouseSteering: !settings.mouseSteering })}
              className={`px-3 py-2.5 hud-chamfer-sm text-xs text-left flex items-center justify-between gap-2 ${
                settings.mouseSteering
                  ? 'border border-cyan-300/70 bg-cyan-950/60 text-cyan-200'
                  : 'hud-btn-ghost text-slate-300'
              }`}
            >
              <span>マウス旋回</span>
              <span className="font-tactical font-bold">{settings.mouseSteering ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => onChange({ autoFire: !settings.autoFire })}
              className={`px-3 py-2.5 hud-chamfer-sm text-xs text-left flex items-center justify-between gap-2 ${
                settings.autoFire
                  ? 'border border-amber-300/70 bg-amber-950/50 text-amber-200'
                  : 'hud-btn-ghost text-slate-300'
              }`}
            >
              <span>自動射撃</span>
              <span className="font-tactical font-bold">{settings.autoFire ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => onChange({ screenShake: !settings.screenShake })}
              className={`px-3 py-2.5 hud-chamfer-sm text-xs text-left flex items-center justify-between gap-2 ${
                settings.screenShake
                  ? 'border border-cyan-300/70 bg-cyan-950/60 text-cyan-200'
                  : 'hud-btn-ghost text-slate-300'
              }`}
            >
              <span>画面揺れ</span>
              <span className="font-tactical font-bold">{settings.screenShake ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          {onOpenLayoutEditor && (
            <button
              type="button"
              onClick={onOpenLayoutEditor}
              className="w-full py-2.5 px-4 hud-chamfer-sm border border-amber-300/50 bg-amber-950/35 hover:bg-amber-900/40 text-amber-200 text-xs font-semibold flex items-center justify-center gap-2 tracking-wide"
            >
              <Move className="w-4 h-4" />
              ボタン配置・大きさ変更
            </button>
          )}
        </div>

        <div className="mt-5 flex items-center justify-between gap-2 border-t border-sky-200/15 pt-4">
          <button
            type="button"
            onClick={() => onChange(DEFAULT_SETTINGS)}
            className="px-3.5 py-2 hud-chamfer-sm hud-btn-ghost text-xs text-slate-300 flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            初期値に戻す
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2 hud-chamfer-sm hud-btn-primary text-xs font-bold text-slate-950 tracking-wider"
          >
            完了
          </button>
        </div>
      </div>
    </div>
  );
}
