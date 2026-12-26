import { create } from 'zustand';
import type { ScannedReceipt } from '@/lib/api/splitBills';
import type { SplitMode } from '@/utils/calculateSplitBill';

export type { SplitMode };

export interface DraftParticipant {
  ref: string;
  userId: string | null;
  guestName: string | null;
  displayName: string;
}

export interface DraftItem {
  ref: string;
  name: string;
  quantity: number;
  unitPrice: string;
  assignments: Record<string, string>;
}

interface SplitDraftState {
  title: string;
  splitMode: SplitMode;
  receiptImagePath: string | null;
  taxAmount: string;
  serviceAmount: string;
  discountAmount: string;
  publicPayoutInfoEnabled: boolean;
  hasEnteredReview: boolean;
  scanConfidence: ScannedReceipt['confidence'] | null;
  scanNotes: string[];
  scanWarningDismissed: boolean;
  participants: DraftParticipant[];
  items: DraftItem[];
  setTitle: (title: string) => void;
  setSplitMode: (mode: SplitMode) => void;
  setReceiptImagePath: (path: string | null) => void;
  setHasEnteredReview: (entered: boolean) => void;
  dismissScanWarning: () => void;
  setCharges: (charges: {
    taxAmount?: string;
    serviceAmount?: string;
    discountAmount?: string;
  }) => void;
  setPublicPayoutInfoEnabled: (enabled: boolean) => void;
  addParticipant: (participant: Omit<DraftParticipant, 'ref'>) => void;
  removeParticipant: (ref: string) => void;
  addItem: (item: { name: string; quantity: number; unitPrice: string }) => void;
  updateItem: (
    ref: string,
    patch: Partial<Pick<DraftItem, 'name' | 'quantity' | 'unitPrice'>>,
  ) => void;
  removeItem: (ref: string) => void;
  toggleItemAssignment: (itemRef: string, participantRef: string) => void;
  setItemAssignmentWeight: (itemRef: string, participantRef: string, weight: number) => void;
  assignAllToItem: (itemRef: string) => void;
  assignAllItemsEqually: () => void;
  applyScannedReceipt: (receipt: ScannedReceipt) => void;
  resetDraft: () => void;
}

let refCounter = 1;
function nextRef(prefix: string): string {
  refCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${refCounter}`;
}

function sanitizeDigits(value: string): string {
  const digits = value.replace(/[^\d]/g, '');
  return digits.length > 0 ? digits.replace(/^0+(?=\d)/, '') : '0';
}

const initialState = {
  title: '',
  splitMode: 'proportional' as SplitMode,
  receiptImagePath: null as string | null,
  taxAmount: '0',
  serviceAmount: '0',
  discountAmount: '0',
  publicPayoutInfoEnabled: false,
  hasEnteredReview: false,
  scanConfidence: null as ScannedReceipt['confidence'] | null,
  scanNotes: [] as string[],
  scanWarningDismissed: false,
  participants: [] as DraftParticipant[],
  items: [] as DraftItem[],
};

export const useSplitDraftStore = create<SplitDraftState>((set) => ({
  ...initialState,
  setTitle: (title) => set({ title }),
  setSplitMode: (splitMode) => set({ splitMode }),
  setReceiptImagePath: (receiptImagePath) => set({ receiptImagePath }),
  setHasEnteredReview: (hasEnteredReview) => set({ hasEnteredReview }),
  dismissScanWarning: () => set({ scanWarningDismissed: true }),
  setCharges: (charges) =>
    set((state) => ({
      taxAmount:
        charges.taxAmount !== undefined ? sanitizeDigits(charges.taxAmount) : state.taxAmount,
      serviceAmount:
        charges.serviceAmount !== undefined
          ? sanitizeDigits(charges.serviceAmount)
          : state.serviceAmount,
      discountAmount:
        charges.discountAmount !== undefined
          ? sanitizeDigits(charges.discountAmount)
          : state.discountAmount,
    })),
  setPublicPayoutInfoEnabled: (publicPayoutInfoEnabled) => set({ publicPayoutInfoEnabled }),
  addParticipant: (participant) =>
    set((state) => {
      if (state.participants.length >= 30) {
        return state;
      }
      if (
        participant.userId &&
        state.participants.some((existing) => existing.userId === participant.userId)
      ) {
        return state;
      }
      const next: DraftParticipant = {
        ref: nextRef('p'),
        userId: participant.userId,
        guestName: participant.userId ? null : (participant.guestName?.trim() || participant.displayName.trim()),
        displayName: participant.displayName.trim(),
      };
      return {
        participants: [...state.participants, next],
      };
    }),
  removeParticipant: (ref) =>
    set((state) => ({
      participants: state.participants.filter((p) => p.ref !== ref),
      items: state.items.map((item) => {
        if (!(ref in item.assignments)) return item;
        const copy = { ...item.assignments };
        delete copy[ref];
        return { ...item, assignments: copy };
      }),
    })),
  addItem: (item) =>
    set((state) => {
      if (state.items.length >= 100) {
        return state;
      }
      const nextItem: DraftItem = {
        ref: nextRef('i'),
        name: item.name.trim(),
        quantity: Math.max(1, Math.min(10_000, Math.round(item.quantity))),
        unitPrice: sanitizeDigits(item.unitPrice),
        assignments: {},
      };
      return {
        items: [...state.items, nextItem],
      };
    }),
  updateItem: (ref, patch) =>
    set((state) => ({
      items: state.items.map((item) => {
        if (item.ref !== ref) return item;
        return {
          ...item,
          name: patch.name !== undefined ? patch.name : item.name,
          quantity:
            patch.quantity !== undefined
              ? Math.max(1, Math.min(10_000, Math.round(patch.quantity)))
              : item.quantity,
          unitPrice:
            patch.unitPrice !== undefined ? sanitizeDigits(patch.unitPrice) : item.unitPrice,
        };
      }),
    })),
  removeItem: (ref) =>
    set((state) => ({
      items: state.items.filter((item) => item.ref !== ref),
    })),
  toggleItemAssignment: (itemRef, participantRef) =>
    set((state) => ({
      items: state.items.map((item) => {
        if (item.ref !== itemRef) return item;
        const nextAssignments = { ...item.assignments };
        if (participantRef in nextAssignments) {
          delete nextAssignments[participantRef];
        } else {
          nextAssignments[participantRef] = '1';
        }
        return { ...item, assignments: nextAssignments };
      }),
    })),
  setItemAssignmentWeight: (itemRef, participantRef, weight) =>
    set((state) => ({
      items: state.items.map((item) => {
        if (item.ref !== itemRef) return item;
        const nextAssignments = { ...item.assignments };
        if (weight <= 0) {
          delete nextAssignments[participantRef];
        } else {
          nextAssignments[participantRef] = String(Math.round(weight));
        }
        return { ...item, assignments: nextAssignments };
      }),
    })),
  assignAllToItem: (itemRef) =>
    set((state) => ({
      items: state.items.map((item) => {
        if (item.ref !== itemRef) return item;
        const nextAssignments: Record<string, string> = {};
        for (const p of state.participants) {
          nextAssignments[p.ref] = '1';
        }
        return { ...item, assignments: nextAssignments };
      }),
    })),
  assignAllItemsEqually: () =>
    set((state) => {
      if (state.participants.length === 0) return state;
      const allEqual: Record<string, string> = {};
      for (const p of state.participants) {
        allEqual[p.ref] = '1';
      }
      return {
        items: state.items.map((item) => ({
          ...item,
          assignments: { ...allEqual },
        })),
      };
    }),
  applyScannedReceipt: (receipt) =>
    set((state) => {
      const nextItems: DraftItem[] = receipt.items.map((item) => ({
        ref: nextRef('i'),
        name: item.name,
        quantity: item.qty,
        unitPrice: sanitizeDigits(item.unit_price),
        assignments: {},
      }));
      const detectedTitle = receipt.merchant_name?.trim();
      const cleanedNotes = (receipt.notes ?? [])
        .map((note) => note.trim())
        .filter((note) => note.length > 0);
      return {
        title: detectedTitle && detectedTitle.length > 0 ? detectedTitle : state.title,
        hasEnteredReview: true,
        scanConfidence: receipt.confidence,
        scanNotes: cleanedNotes,
        scanWarningDismissed: false,
        items: nextItems,
        taxAmount: sanitizeDigits(receipt.tax_amount),
        serviceAmount: sanitizeDigits(receipt.service_amount),
        discountAmount: sanitizeDigits(receipt.discount_amount),
      };
    }),
  resetDraft: () => set(initialState),
}));
