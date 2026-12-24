import { create } from 'zustand';

export type SplitMode = 'proportional' | 'equal';

interface SplitDraftState {
  title: string;
  splitMode: SplitMode;
  setTitle: (title: string) => void;
  setSplitMode: (mode: SplitMode) => void;
  resetDraft: () => void;
}

const initialState = {
  title: '',
  splitMode: 'proportional' as SplitMode,
};

export const useSplitDraftStore = create<SplitDraftState>((set) => ({
  ...initialState,
  setTitle: (title) => set({ title }),
  setSplitMode: (splitMode) => set({ splitMode }),
  resetDraft: () => set(initialState),
}));
