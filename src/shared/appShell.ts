export type AppMenuCommand = 'choose-repository';

export interface ActiveRepositoryReference {
  owner: string;
  name: string;
}

export interface AppShellBridge {
  setActiveRepository(
    repository: ActiveRepositoryReference | null,
  ): Promise<void>;
  onMenuCommand(listener: (command: AppMenuCommand) => void): () => void;
}
