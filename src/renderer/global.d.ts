import type { BptBridge } from '../shared/bridge';

declare global {
  interface Window {
    readonly bpt: BptBridge;
  }
}

export {};
