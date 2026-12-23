import type { MyAd, MyRewardRequest } from '@/api/advertisers';
import type { CouponOffer } from '@/api/engagement';
import { create } from 'zustand';

/** What the three buttons on «شجرتي» create. */
export type CreateKind = 'ad' | 'coupon' | 'reward';

type SheetName =
  | 'ad'
  | 'myAds'
  | 'reward'
  | 'myRewards'
  | 'coupon'
  | 'myOffers'
  | 'request'
  | 'about'
  | 'helpers'
  | 'deliver';

interface Editing {
  ad: MyAd | null;
  coupon: CouponOffer | null;
  reward: MyRewardRequest | null;
}
const NOTHING: Editing = { ad: null, coupon: null, reward: null };

/** Which advertiser/reward-creator sheet is open (opened from the home page, «شجرتي» and «⋮»). */
export const useAdvertiserSheets = create<{
  sheet: SheetName | null;
  editing: Editing;
  /** What «about» explains. */
  about: CreateKind;
  open: (sheet: SheetName, editing?: Partial<Editing>) => void;
  openAbout: (kind: CreateKind) => void;
  close: () => void;
}>()((set) => ({
  sheet: null,
  editing: NOTHING,
  about: 'ad',
  open: (sheet, editing) => set({ sheet, editing: { ...NOTHING, ...editing } }),
  openAbout: (about) => set({ sheet: 'about', about, editing: NOTHING }),
  close: () => set({ sheet: null, editing: NOTHING }),
}));
