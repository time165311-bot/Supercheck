import { useEffect, useRef } from 'react';

export type HistoryLayerPriority = 1 | 2 | 3 | 4;

export interface HistoryLayerOptions {
  id: string;
  isOpen: boolean;
  priority: HistoryLayerPriority;
  onClose: () => void;
}

interface ActiveHistoryLayer {
  id: string;
  priority: HistoryLayerPriority;
  seq: number;
  onClose: () => void;
}

const activeLayers: ActiveHistoryLayer[] = [];
const closingViaPopstateIds = new Set<string>();
let seqCounter = 0;
let ignoreNextPopCount = 0;
let globalListenerAttached = false;

function ensureRootHistoryGuard(): void {
  if (typeof window === 'undefined') return;
  try {
    const st = window.history.state;
    if (!st || !st.acNav) {
      window.history.replaceState({ acNav: true, acGuard: true, layerId: 'root-guard' }, '');
      window.history.pushState({ acNav: true, acHome: true, layerId: 'home' }, '');
    } else if (st.acGuard) {
      window.history.pushState({ acNav: true, acHome: true, layerId: 'home' }, '');
    }
  } catch {
    // Ignore history API restrictions in embedded frames if any
  }
}

function getTopmostLayer(): ActiveHistoryLayer | null {
  if (activeLayers.length === 0) return null;
  let best = activeLayers[0];
  for (let i = 1; i < activeLayers.length; i++) {
    const candidate = activeLayers[i];
    if (
      candidate.priority < best.priority ||
      (candidate.priority === best.priority && candidate.seq > best.seq)
    ) {
      best = candidate;
    }
  }
  return best;
}

function handleGlobalPopState(): void {
  if (ignoreNextPopCount > 0) {
    ignoreNextPopCount -= 1;
    return;
  }

  const topmost = getTopmostLayer();
  if (topmost) {
    const idx = activeLayers.findIndex((l) => l.id === topmost.id);
    if (idx !== -1) {
      activeLayers.splice(idx, 1);
    }
    closingViaPopstateIds.add(topmost.id);
    try {
      topmost.onClose();
    } finally {
      window.setTimeout(() => {
        closingViaPopstateIds.delete(topmost.id);
      }, 60);
    }
    return;
  }

  // Already at home dashboard with no open modals/sub-views: keep a guard state so back button won't exit app
  if (typeof window !== 'undefined') {
    try {
      const st = window.history.state;
      if (!st || st.acGuard || !st.acHome) {
        window.history.pushState({ acNav: true, acHome: true, layerId: 'home' }, '');
      }
    } catch {
      // Ignore history API errors
    }
  }
}

export function attachNavigationHistoryListener(): () => void {
  if (typeof window === 'undefined') return () => {};
  ensureRootHistoryGuard();
  if (!globalListenerAttached) {
    window.addEventListener('popstate', handleGlobalPopState);
    globalListenerAttached = true;
  }
  return () => {
    if (globalListenerAttached) {
      window.removeEventListener('popstate', handleGlobalPopState);
      globalListenerAttached = false;
    }
  };
}

function registerLayer(
  id: string,
  priority: HistoryLayerPriority,
  onCloseRef: { current: () => void }
): () => void {
  if (typeof window !== 'undefined' && !globalListenerAttached) {
    attachNavigationHistoryListener();
  }

  const existingIdx = activeLayers.findIndex((l) => l.id === id);
  let layerSeq: number;
  if (existingIdx !== -1) {
    layerSeq = activeLayers[existingIdx].seq;
    activeLayers[existingIdx].priority = priority;
    activeLayers[existingIdx].onClose = () => onCloseRef.current();
  } else {
    layerSeq = ++seqCounter;
    activeLayers.push({
      id,
      priority,
      seq: layerSeq,
      onClose: () => onCloseRef.current(),
    });
    if (typeof window !== 'undefined') {
      try {
        window.history.pushState({ acNav: true, layerId: id, seq: layerSeq, priority }, '');
      } catch {
        // Ignore history pushState errors
      }
    }
  }

  return () => {
    const idx = activeLayers.findIndex((l) => l.id === id && l.seq === layerSeq);
    if (idx !== -1) {
      activeLayers.splice(idx, 1);
    }

    if (closingViaPopstateIds.has(id)) {
      closingViaPopstateIds.delete(id);
      return;
    }

    // Closed via UI button (X / Back / Save / Cancel): pop the matching history entry cleanly
    // Deferred slightly so simultaneous route+modal transitions (e.g. closing modal & opening a view) don't pop the new state
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        try {
          if (
            window.history.state &&
            window.history.state.layerId === id &&
            window.history.state.seq === layerSeq
          ) {
            ignoreNextPopCount += 1;
            window.history.back();
          }
        } catch {
          // Ignore history back errors
        }
      }, 25);
    }
  };
}

/**
 * Registers a UI layer (nested popup, modal, sub-view, or category view) into the unified hierarchical history stack.
 * Back navigation closes exactly one topmost layer at a time in strict priority order:
 * 1: Nested popups (date pickers, confirm dialogs, image lightboxes)
 * 2: Main modals (EditItemModal, NotificationModal, ProfileModal, SettingsModal, AdminCenterModal, Report PDF)
 * 3: Sub-views inside a category (FloorMap selected room, Cloud drawer sub-view)
 * 4: Category views -> back to Dashboard home
 */
export function useHistoryLayer({ id, isOpen, priority, onClose }: HistoryLayerOptions): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    return registerLayer(id, priority, onCloseRef);
  }, [id, isOpen, priority]);
}

/**
 * Initializes the root browser history guard & global popstate listener once at the app shell.
 */
export function useNavigationHistoryRoot(): void {
  useEffect(() => {
    return attachNavigationHistoryListener();
  }, []);
}
