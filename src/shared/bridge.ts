import type { AuthBridge } from './githubAuth';

export interface BptBridge {
  readonly appName: string;
  readonly appShortName: string;
  readonly platform: NodeJS.Platform;
  readonly auth: AuthBridge;
}
