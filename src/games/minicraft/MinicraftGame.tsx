import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import type { GameComponentProps } from '../registry';

interface MinicraftWindow extends Window {
  saveGame?: (quiet?: boolean) => void;
}

export const MINICRAFT_STORAGE_KEY_SAVE = 'mcSave1';
export const MINICRAFT_STORAGE_KEY_SETTINGS = 'mcS';

export function loadMinicraftRecordSummary(): string | null {
  try {
    const rawSave = localStorage.getItem(MINICRAFT_STORAGE_KEY_SAVE);
    if (rawSave) {
      const parsed = JSON.parse(rawSave) as {
        cr?: boolean;
        seed?: number;
        dim?: number;
      };
      const mode = parsed.cr ? 'クリエイティブ' : 'サバイバル';
      const seedPart = typeof parsed.seed === 'number' ? ` · シード ${parsed.seed}` : '';
      const dimPart = parsed.dim ? ' · ネザー' : '';
      return `${mode}${seedPart}${dimPart}`;
    }
    if (localStorage.getItem(MINICRAFT_STORAGE_KEY_SETTINGS)) {
      return '設定保存済み';
    }
    return null;
  } catch {
    return null;
  }
}

export default function MinicraftGame({ onExit }: GameComponentProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const observerRef = useRef<MutationObserver | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [showExitButton, setShowExitButton] = useState(true);

  const syncMenuVisibility = useCallback(() => {
    try {
      const doc = iframeRef.current?.contentDocument;
      if (!doc) return;
      const menuEl = doc.getElementById('menu');
      const setEl = doc.getElementById('set');
      const isMenuOpen = menuEl ? !menuEl.classList.contains('hide') : true;
      const isSetOpen = setEl ? !setEl.classList.contains('hide') : false;
      setShowExitButton(isMenuOpen || isSetOpen);
    } catch {
      setShowExitButton(true);
    }
  }, []);

  const attachMenuObserver = useCallback(() => {
    observerRef.current?.disconnect();
    observerRef.current = null;
    try {
      const doc = iframeRef.current?.contentDocument;
      if (!doc) return;
      syncMenuVisibility();
      const observer = new MutationObserver(() => {
        syncMenuVisibility();
      });
      const menuEl = doc.getElementById('menu');
      const setEl = doc.getElementById('set');
      if (menuEl) {
        observer.observe(menuEl, { attributes: true, attributeFilter: ['class'] });
      }
      if (setEl) {
        observer.observe(setEl, { attributes: true, attributeFilter: ['class'] });
      }
      observerRef.current = observer;
    } catch {
      setShowExitButton(true);
    }
  }, [syncMenuVisibility]);

  const saveAndReleaseLock = useCallback(() => {
    try {
      const win = iframeRef.current?.contentWindow as MinicraftWindow | null;
      win?.saveGame?.(true);
      const doc = iframeRef.current?.contentDocument;
      if (doc?.pointerLockElement) {
        doc.exitPointerLock();
      }
      if (doc?.fullscreenElement && doc.exitFullscreen) {
        void doc.exitFullscreen();
      }
    } catch {
      // Ignore cross-frame or pointer-lock cleanup errors
    }
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    } catch {
      // Ignore pointer-lock errors
    }
  }, []);

  useEffect(() => {
    return () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      saveAndReleaseLock();
    };
  }, [saveAndReleaseLock]);

  const handleIframeLoad = useCallback(() => {
    setIsLoaded(true);
    attachMenuObserver();
  }, [attachMenuObserver]);

  const handleExit = useCallback(() => {
    saveAndReleaseLock();
    onExit?.();
  }, [saveAndReleaseLock, onExit]);

  return (
    <div className="fixed inset-0 z-20 bg-[#0b0e12] overflow-hidden select-none">
      {!isLoaded && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#0b0e12] text-[#eef2f3] px-6">
          <div className="text-center space-y-3">
            <p className="font-display text-2xl font-bold tracking-tight">ミニクラフト</p>
            <p className="text-sm text-[#95a2b0]">ブロックワールドを生成しています...</p>
          </div>
        </div>
      )}

      <iframe
        ref={iframeRef}
        src="/assets/aistudio/________1__c07bab2d.html"
        title="ミニクラフト"
        allow="fullscreen; pointer-lock"
        allowFullScreen
        onLoad={handleIframeLoad}
        className="w-full h-full border-0 block"
      />

      {onExit && (!isLoaded || showExitButton) && (
        <button
          type="button"
          onClick={handleExit}
          className="fixed top-[calc(env(safe-area-inset-top,0px)+10px)] right-3 z-30 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#eef2f3] bg-[#131820]/90 hover:bg-[#1f2733] backdrop-blur-md border border-white/15 hover:border-white/30 rounded-md shadow-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          DopadopaRoomへ戻る
        </button>
      )}
    </div>
  );
}
