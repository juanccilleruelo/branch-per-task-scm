import type { AppShellBridge } from './appShell';
import type { AuthBridge } from './githubAuth';
import type { GitHubDataBridge } from './githubRepository';
import type { UiSettingsBridge } from './uiSettings';

export interface BptBridge {
  readonly appName: string;
  readonly appShortName: string;
  readonly platform: NodeJS.Platform;
  readonly auth: AuthBridge;
  readonly data: GitHubDataBridge;
  readonly settings: UiSettingsBridge;
  readonly app: AppShellBridge;
}
