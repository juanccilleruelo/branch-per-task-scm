export type AppMenuCommand = 'choose-repository';

export interface ActiveRepositoryReference {
  owner: string;
  name: string;
}

export interface AppShellBridge {
  openExternal(url: string): Promise<void>;
  setActiveRepository(
    repository: ActiveRepositoryReference | null,
  ): Promise<void>;
  onMenuCommand(listener: (command: AppMenuCommand) => void): () => void;
}
