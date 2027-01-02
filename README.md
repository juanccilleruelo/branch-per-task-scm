# One Branch per Task

![Branch per Task SCM](images/repository-open-graph.png)

## Statement of intent

This project is not intended to be an academic lesson on how to approach this software configuration management (SCM) pattern. It aims to create an application that leverages GitHub to help us implement the technique in the simplest and most efficient way possible.

The application's initial versions will probably not cover every feature of the pattern, but they must cover at least the essential part.

## What is Git, in essence?

Git is, in essence, a **distributed version control system**.

Its fundamental elements are:

- **Commit:** an identifiable snapshot of the state of the project's files.
- **Branch:** an independent line of development within the project.
- **Merge:** the integration of separate lines of development.
- **Tag:** a label used to identify a specific version.

Git knows what changes exist and how they relate to one another. But it does not know which tasks they represent, which unit tests they must pass, or why they should be included in a release.

This is precisely where the value of the application lies: **transforming version control into a task-oriented software configuration management system.**

## Implementation plan

The execution plan for the MVP is in [doc/MVP-Plan.md](doc/MVP-Plan.md).

### Block 1 — Issue management

The first block is managing issues from within our application: each GitHub issue becomes a task in the project under development. Issues can be created from the application itself, and in this project we call them **Tasks**.

- **Type:** every issue is clearly identified as a GitHub issue type (`Task`, `Bug`, or `Feature` by default). The type is mandatory in our application, even though GitHub does not require it.
- **Effort and Priority:** both GitHub issue fields are mandatory, so the workflow aligns with Agile development practices.
- **State:** the issue status is controlled by our application through GitHub issue statuses.

### Block 2 — Task branches

At the appropriate point, each Task becomes a branch of the repository. The mechanics of this transition will be detailed later. Every branch must include:

- **Problem description:** the problem to solve, the bug to fix, or the new functionality to implement.
- **Unit tests:** the type of functional unit tests that must be implemented as part of the Task.
- **Integration tests:** at least one or two integration tests, to be detailed later.
- **Completion report:** how the work was done, and the decisions taken on details not covered by the requirements.
- **Test status:** at least initially, we assume that all unit tests have passed before delivery.

### Block 3 — Typed task comments

The application maintains typed content for each Task. The Description lives in the GitHub issue body; the other types are comments that begin with a visible Markdown heading matching their BPT block title, followed by a hidden marker. BPT hides both the heading and the marker in its block view. The marker includes a hidden notice that identifies the comment as a BPT (branch-per-task-scm) block marker and warns against editing it manually. For example:

```markdown
### Implementation

<!-- bpt:comment {"schema":1,"kind":"implementation"}
This hidden comment is a BPT (branch-per-task-scm) block marker. Do not edit this comment manually. -->

Implementation notes.
```

Markers created by earlier BPT versions remain valid. The next time a block is saved, the comment is rewritten in this layout and receives the notice. Plain comments without a marker are treated as `comment`.

The application writes these blocks and plain comments through GitHub, but it does not modify repository files, branches, or commits.

The application presents these blocks in the following fixed order, regardless of how GitHub orders the comments in its web interface:

| Type | Required | Purpose |
|---|---|---|
| `description` | Required | Description of the problem, bug, or improvement; stored in the issue body. |
| `proposal` | Optional | Non-technical description of the proposal. |
| `implementation` | Required | Proposed implementation of the solution. |
| `resolution` | Optional | Variations from the implementation proposal, when they exist. |
| `unit_tests` | Optional (recommended) | Human-language description of the unit tests to implement. |
| `integration_tests` | Required | Description of the integration tests; details to be defined later. |
| `problems` | Optional | Notes about any difficulties encountered during implementation. |
| `comment` | Optional; may be unmarked | Free-form comments, in any order; displayed chronologically. |

To keep maintenance simple and intuitive, the application keeps one canonical block per type. It can edit that block in place without creating duplicate comments. The exception is `comment`, which is a chronological stream and can be written directly on GitHub.

A Task can only be closed when its required blocks are present: description, integration tests, and implementation. Unit tests are recommended but not enforced.

**Deferred limitation:** GitHub's web interface does not understand these types, nor can it show which kind of content is being added or changed. That distinction depends on the application. This limitation is accepted for now.

## Development

The desktop application is built with Electron Forge, TypeScript and React. Node.js 24 or later and npm are required.

```powershell
npm install
npm start
npm test
```

`npm start` launches the development shell. On Windows it starts Electron with the Chromium sandbox disabled because the development runtime was crashing before the application started on the development machine. Packaged builds keep the normal Electron sandbox and fuse configuration.

On Windows, the development launcher uses a cached copy of the Electron runtime under the user's local application-data directory. This keeps the development executable outside any restricted workspace location and prevents Windows integrity policies from blocking browser launch or settings storage.

Hot module replacement is disabled temporarily in development because Electron 45 removed a Node module that Forge's webpack dev client injects into sandboxed preload scripts. Reload the window (Ctrl+R) to pick up renderer changes.

### GitHub sign-in

The application signs in with GitHub OAuth Device Flow. Start the application, select **Sign in with GitHub**, and enter the code shown in the window at `https://github.com/login/device`. The requested `repo` scope covers public and private repositories. The application stores the OAuth access and refresh tokens with Electron `safeStorage` in the application's user-data directory; no OAuth client secret is embedded or required. The public OAuth App client ID is configured in [src/main/github/config.ts](src/main/github/config.ts).

After sign-in, the GitHub Tasks workspace lists accessible repositories and their Tasks. The top bar shows the current repository with a lock that indicates whether it is private or public; selecting it opens the repository chooser. The last selected repository is restored on the next launch. The GitHub menu opens the repository chooser and the native metadata probe window, which shows the repository's issue type, issue field, and issue status definitions.

The Tasks list supports search and native Type and Status filters, plus **New Task**. The New Task dialog reads the repository's GitHub issue types, issue fields, and issue statuses and requires Title, Type, Effort, Priority, and an open Status. Description is optional at creation and becomes the issue body. Existing issues that lack required metadata are marked incomplete until it is filled.

Task numbers are displayed as `#0002`, zero-padded to at least four digits. On GitHub, the same identifier appears at the start of the issue title as `#0002 · Title`. BPT hides that prefix in its own title display, re-applies it when a Task title is created or edited, and normalizes unprefixed titles when a repository is loaded. The issue body does not contain hidden task-number metadata.

The Task header exposes **Edit metadata** for Title, Type, Effort, Priority, and Status. Updating these values preserves the repository's other GitHub issue field values. Moving an open Task to a closing status (Done, Not planned, or Duplicate) requires the mandatory metadata and the required blocks: Description, Implementation, and Integration Tests. Duplicate requires selecting another Task from the current repository. Moving an already closed Task does not repeat the required-block check.

A Task screen shows the typed blocks in their fixed order (Description, Proposal, Implementation, Resolution, Unit Tests, Integration Tests, Problems) and the chronological comments. Typed blocks and plain comments can be added or edited through a Markdown source and preview dialog. Saves are sent to GitHub first and the local cache is refreshed afterwards. Typed-comment markers are written and parsed by the application, not by hand. Repository operations and AI handoff come in later phases.

### Local cache

The application caches repositories, issues, native metadata definitions, and comments in `bpt-cache.db` in the application's user-data directory, using Node's built-in SQLite. The cache uses versioned migrations and never contains GitHub tokens. GitHub remains the source of truth: if GitHub cannot be reached, the application shows previously cached data with a clear warning, and the cache can be deleted safely because it is downloaded again on the next synchronization. Use **GitHub → Clear local cache…** to remove it from the application.

### Unit-test runner

Unit tests have their own standalone Electron application. It does not depend on Visual Studio Code or on an external test runner.

```powershell
npm run test:runner
```

The runner opens its own window. Press `F5` inside the window, or use **Run tests**, to execute the unit suite. Results appear as a pass/fail tree with durations and failure details. It is a separate desktop application, not a Visual Studio Code view.

For command-line checks and automation:

```powershell
npm run test:runner:cli
```

The CLI runs the same Vitest suite, prints each test, and exits with code `0` when all tests pass or a non-zero code when any test fails. The packaged executable supports the same mode with `--cli`.

To build the standalone test-runner executable for the current platform:

```powershell
npm run test:runner:package
```

The executable is written under `out/test-runner/`. On Windows it is `BPT-TestRunner.exe`. The regular `npm test` command remains available for CI and runs Vitest directly.

### Visual Studio Code

Open the project folder in Visual Studio Code and press `F5` to compile and launch the development shell. The build output appears in the integrated terminal, and the window opens when compilation finishes. F5 runs without attaching the debugger. `Shift+F5` stops the running application. `Ctrl+Shift+B` runs the default build task and packages the application. For the same development launch from a terminal, use `npm start`.

The workspace exposes one main-application launch configuration, **Electron: Launch**. The unit-test runner is launched from its own window or executable, not from the VS Code Run and Debug list.

The launch configuration is in [.vscode/launch.json](.vscode/launch.json); the build, test, typecheck and lint tasks are in [.vscode/tasks.json](.vscode/tasks.json).

Other checks:

```powershell
npm run typecheck
npm run lint
npm run package
```
