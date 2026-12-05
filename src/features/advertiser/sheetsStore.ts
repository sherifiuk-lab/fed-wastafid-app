import type { MyAd } from '@/api/advertisers';
import { create } from 'zustand';

type SheetName =
  | 'ad'
  | 'myAds'
  | 'reward'
  | 'myRewards'
  | 'coupon'
  | 'myOffers'
  | 'request'
  | 'helpers'
  | 'deliver';

/** Which advertiser/reward-creator sheet is open (opened from the home page and «⋮»). */
export const useAdvertiserSheets = create<{
  sheet: SheetName | null;
  editing: MyAd | null;
  open: (sheet: SheetName, editing?: MyAd | null) => void;
  close: () => void;
}>()((set) => ({
  sheet: null,
  editing: null,
  open: (sheet, editing = null) => set({ sheet, editing }),
  close: () => set({ sheet: null, editing: null }),
}));
