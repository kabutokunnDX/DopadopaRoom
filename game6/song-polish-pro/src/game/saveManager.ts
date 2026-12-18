import { SAVE_STORAGE_KEY, getCityRank } from './constants';
import type { CityEngine } from './engine';

const SLOTS_KEY = 'minicity_slots_v1';

export interface SaveSlotRecord {
  id: string;
  name: string;
  savedAt: number;
  pop: number;
  money: number;
  year: number;
  month: number;
  rank: string;
  ownedChunks: number;
  payload: ReturnType<CityEngine['exportPayload']>;
}

export function listSaveSlots(): (SaveSlotRecord | null)[] {
  try {
    const raw = localStorage.getItem(SLOTS_KEY);
    if (!raw) return [null, null, null];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [null, null, null];
    return [parsed[0] || null, parsed[1] || null, parsed[2] || null];
  } catch {
    return [null, null, null];
  }
}

export function saveToSlot(slotIndex: 0 | 1 | 2, engine: CityEngine, customName?: string): SaveSlotRecord | null {
  try {
    const slots = listSaveSlots();
    const snap = engine.getHudSnapshot();
    const name = (customName ?? engine.cityName).trim() || `セーブ ${slotIndex + 1}`;
    engine.cityName = name;
    const record: SaveSlotRecord = {
      id: `slot-${slotIndex + 1}`,
      name,
      savedAt: Date.now(),
      pop: Math.round(snap.stats.pop),
      money: snap.money,
      year: snap.year,
      month: snap.month,
      rank: getCityRank(snap.stats.pop),
      ownedChunks: snap.ownedChunks,
      payload: engine.exportPayload(),
    };
    slots[slotIndex] = record;
    localStorage.setItem(SLOTS_KEY, JSON.stringify(slots));
    engine.saveToStorage();
    return record;
  } catch {
    return null;
  }
}

export function loadFromSlot(slotIndex: 0 | 1 | 2, engine: CityEngine): SaveSlotRecord | null {
  const slots = listSaveSlots();
  const slot = slots[slotIndex];
  if (!slot) return null;
  const ok = engine.importPayload(slot.payload);
  if (!ok) return null;
  engine.saveToStorage();
  return slot;
}

export function deleteSlot(slotIndex: 0 | 1 | 2): boolean {
  try {
    const slots = listSaveSlots();
    slots[slotIndex] = null;
    localStorage.setItem(SLOTS_KEY, JSON.stringify(slots));
    return true;
  } catch {
    return false;
  }
}

export function getAutoSaveMeta(): {
  savedAt: number;
  name: string;
  pop: number;
  money: number;
  year: number;
  month: number;
} | null {
  try {
    const raw = localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || d.version !== 1) return null;
    const day = typeof d.day === 'number' ? d.day : 0;
    return {
      savedAt: Date.now(),
      name: typeof d.cityName === 'string' ? d.cityName : 'ニュータウン',
      pop: 0,
      money: typeof d.money === 'number' ? Math.round(d.money) : 20000,
      year: 2000 + ((day / 360) | 0),
      month: ((day / 30) | 0) % 12 + 1,
    };
  } catch {
    return null;
  }
}

export function exportCityJson(engine: CityEngine) {
  const payload = engine.exportPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (engine.cityName || 'minicity').replace(/[\\/:*?"<>|]/g, '_');
  a.href = url;
  a.download = `${safeName}_${2000 + ((engine.day / 360) | 0)}_${((engine.day / 30) | 0) % 12 + 1}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
