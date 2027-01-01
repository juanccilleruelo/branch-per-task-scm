export interface UiSettings {
  lastRepository: string | null;
}

export interface UiSettingsBridge {
  get(): Promise<UiSettings>;
  setLastRepository(fullName: string): Promise<UiSettings>;
}
