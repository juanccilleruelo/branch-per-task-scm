# Branch per Task SCM — MVP plan

Status: v0.4 — decisions incorporated · 2026-12-26

This plan turns the product intent and the implementation blocks in the [README](../README.md) into a first usable version of the application.

## 1. Objective

The MVP is the smallest end-to-end version that proves the value of the product: a cross-platform desktop application for Windows, macOS and Linux that signs in with a GitHub account, selects a repository, presents its issues as Tasks, and manages their typed comments in a fixed, application-defined order.

The MVP must demonstrate five things:

1. A user can authenticate with GitHub, stay signed in and sign out.
2. The application can read issues and comments from a repository.
3. A Task can be created with its mandatory metadata stored natively in GitHub.
4. Typed comments can be created and updated through the application, with GitHub as the source of truth and SQLite as a disposable cache.
5. The application can be built and run on Windows, macOS and Linux.

The application does not modify repository content in this MVP. It has no branch, file or commit operations. Its GitHub write operations are limited to issue data (title, body, type, fields and status) and comments. The planned evolution into direct AI collaboration and local repository work is described in Section 8.2 and is intentionally outside this MVP.

## 2. Scope

### In scope

- GitHub OAuth device-flow authentication and sign-out on all target platforms.
- Selection of one active repository, public or private.
- Listing issues as Tasks, with search and basic filters.
- Creating a Task as a GitHub issue with mandatory Type, Effort and Priority values.
- Editing the Task title and Description (the issue body).
- An application-controlled Task status backed by GitHub issue statuses.
- Reading, displaying and editing all typed comment blocks in the fixed order defined in the README.
- Creating and updating one canonical comment per typed block.
- Adding plain comments.
- A disposable SQLite cache of GitHub data with explicit refresh and conflict handling.
- Copying a Task brief for an external AI coding agent and importing its structured response for review.
- Native installers or packages for Windows, macOS and Linux.

### Out of scope

- Any change to repository content in this MVP, including branches, files and commits.
- Branch creation, branch naming and branch operations.
- Release management, dependency graphs, integration gates and task selection for releases.
- Running tests or validating test results.
- Direct invocation of an AI provider or coding agent from the application.
- Multi-repository workspaces, multiple simultaneous repositories and team administration.
- Offline editing. Cached content is readable offline, but writes require GitHub connectivity.
- Local-only Task metadata, local state as a source of truth, local drafts and offline write queues.
- Mobile and web clients.

The future direct-AI/local-repository path described in Section 8.2 is a deliberate scope expansion for a later version, not a hidden part of the MVP.

### Definition of done

The MVP is done when:

- a new user can sign in, choose a repository, open an existing issue and see its comments;
- the user can create a Task with a GitHub issue type and the required GitHub issue fields;
- clearing the local SQLite cache and restarting the application recovers Type, Effort, Priority, status and comments from GitHub;
- required blocks are enforced before the application moves a Task to a closing status;
- editing a typed block updates the canonical GitHub comment and survives a restart;
- an external GitHub edit is detected as a conflict instead of being silently overwritten;
- a Task brief can be copied and a structured AI response can be previewed and applied to typed blocks;
- the application does not write repository content;
- automated tests pass and the user-testing scenarios in Section 10 have been executed;
- installers or packages run on clean Windows, macOS and Linux environments.

## 3. Technical decisions

| Area | Decision | Reason |
|---|---|---|
| Platform | Windows x64, macOS (x64 and Apple silicon), Linux x64 | Multiplatform is a requirement from the start. |
| Language and runtime | TypeScript in strict mode on Electron (Node.js in the main process) | Same technology family as GitHub Desktop; shared code and UI across platforms. |
| UI framework | Our own React components and SCSS/CSS, using Primer design tokens and Octicons as libraries | Close to the GitHub Desktop visual language while keeping the implementation and identity our own. |
| IDE | Visual Studio Code | Already installed and well suited to TypeScript and Electron. |
| Build and packaging | Electron Forge with webpack, npm and TypeScript | The tooling family used by GitHub Desktop; produces packages for each target OS. |
| GitHub API | `@octokit/rest` for GitHub REST, `@octokit/graphql` for repository issue field definitions, and GitHub's OAuth endpoints directly for Device Flow and token refresh | Official clients for issues and comments; issue types and planning statuses use repository-scoped REST endpoints, while repository issue fields are available through GraphQL. Requests use GitHub REST API version `2026-03-10`; direct OAuth requests preserve expiring-access-token refresh data without embedding a client secret. |
| Authentication | GitHub OAuth Device Flow with the `repo` scope for public and private repositories; access and refresh tokens protected with Electron `safeStorage` | Accepted flow; no client secret embedded; OS-backed token protection and refresh-token renewal. |
| Local storage | SQLite cache through Node's built-in `node:sqlite`; small JSON settings file | Minimum local data; no native database dependency; cache is disposable. |
| Markdown | `marked` for parsing and DOMPurify for sanitizing | The same general approach as GitHub Desktop; comments remain Markdown and are rendered safely. |
| Tests | Vitest for unit tests inside a standalone Electron test-runner application with its own results window, F5 run action, packaged executable and headless CLI mode; Playwright for Electron end-to-end tests | Unit tests must be usable without VS Code or an external test runner; CLI mode supports automated progress checks, and end-to-end tests still exercise the real desktop application. |
| Rendering boundary | Electron main process, preload bridge and React renderer with `contextIsolation` enabled and Node integration disabled | Keeps secrets, GitHub access and SQLite out of the renderer. |

### Visual and technology reference

[GitHub Desktop](https://github.com/desktop/desktop) is the reference for both the technology stack and the visual language. Its public repository describes an Electron-based application written in TypeScript with React, bundled with webpack and packaged with Electron Forge. It uses Primer design tokens, Octicons, `marked` for Markdown and Playwright for end-to-end tests.

GitHub Desktop is distributed under the MIT license, but the license explicitly excludes GitHub's trademarks and logo designs. We use it as a reference only and will implement the interface with our own React components and styles. We will not copy GitHub Desktop source code or assets. Open-source libraries such as Octicons and Primer design tokens are used directly under their own licenses. If the team later decides to reuse GitHub Desktop code or assets, that decision must be documented and its license and trademark implications reviewed first. The product must always use its own name, icon and branding and must not reproduce GitHub logos or the GitHub Desktop identity. GitHub Desktop's official installers cover macOS and Windows; this application also targets Linux, which Electron supports.

## 4. Solution structure

```text
src/
  main/       Electron main process: window lifecycle, OAuth, safeStorage, SQLite cache, GitHub API
  preload/    contextBridge API exposed to the renderer
  renderer/   React UI, state, Markdown rendering
  shared/     Types, marker parser, ordering, validation, schemas
tests/
  unit/       Vitest
  runner/     standalone Electron test-runner application
  e2e/        Playwright against the Electron app
```

Key boundaries:

- `IGitHubGateway` isolates issues, issue types, issue fields, issue statuses and comments.
- `IAuthService` owns the device-flow login, token protection, refresh-token renewal and sign-out.
- `ITaskCache` and `ISyncService` own SQLite access and synchronization.
- `IGitHubCommentParser` turns comment bodies into `kind`, canonical flag and marker metadata.
- `IAiHandoffService` builds the brief and validates imported structured results.
- The preload script exposes only explicit, typed operations; the renderer never receives the GitHub token or direct Node.js access.
- No repository-content client is implemented in this MVP.

## 5. GitHub-first data model and local cache

### 5.1 Source of truth

| Data | Source of truth | Local role |
|---|---|---|
| Repository identity | GitHub | Cached reference |
| Issue number, title, body (Description), author and timestamps | GitHub | Cache |
| Issue type | GitHub issue types | Cache |
| Effort and Priority | GitHub issue fields | Cache |
| Task status | GitHub issue statuses | Cache |
| Comments and their markers | GitHub | Cache and parsed index |
| OAuth access and refresh tokens | Operating-system protected storage via Electron `safeStorage` | Not stored in SQLite |
| Application preferences | Local settings file | Local only: window state, last repository, theme preference |

The MVP stores Task metadata in GitHub from the start. GitHub is the system of record; SQLite never is.

### 5.2 GitHub-native metadata

GitHub now provides native issue types, issue fields and issue statuses. Wherever a native GitHub construct can represent the data, it is used:

- **Type** uses the GitHub issue type (default values are `Bug`, `Task` and `Feature`, and accounts can customize them).
- **Effort** and **Priority** use GitHub issue fields (GitHub ships default `Priority` and `Effort` fields, and accounts can customize the field definitions and options).
- **Status** uses the GitHub issue status (current available values include `Backlog`, `Todo`, `In progress`, `In review`, `Done`, `Not planned` and `Duplicate`, with a `Draft` status in preview). At the time of writing, issue statuses are a fixed catalog: GitHub does not expose an operation to create custom issue statuses.
- **Description** uses the issue body.
- Hidden markers remain only where GitHub has no native equivalent: the typed comment structure.

The application must read the available issue types, field definitions, field options and statuses from GitHub at runtime. It must not hard-code a list that can be customized in GitHub. Missing required fields or unavailable preview features are shown as actionable issues, not replaced by local values.

The runtime probe uses repository-scoped REST endpoints for issue types and issue statuses (named planning statuses in the API), and the repository's GraphQL `issueFields` connection with GitHub's issue-fields feature headers for field definitions. These calls use REST API version `2026-03-10` and stay within the `repo` OAuth scope.

Type, Effort, and Priority are mandatory metadata for Task creation and metadata edits. New Tasks must also select an explicit open Status. Imported issues missing mandatory metadata are marked incomplete and cannot reach a closing status until the values are filled. The values themselves always come from GitHub.

If the project needs workflow states beyond GitHub's fixed status catalog, they must be represented by another GitHub-native construct, such as a custom single-select issue field, and documented as a deliberate deviation. A local status is never an option.

### 5.3 Minimum local data

Only the following data lives on the computer:

- the OAuth access and refresh tokens, protected by the operating system;
- a small settings file (last active repository, window state and theme preference);
- a disposable SQLite cache of GitHub issue, field, status and comment data.

There is no local-only Task metadata, no local workflow state, no local draft and no offline write queue. Deleting the SQLite cache must lose nothing that cannot be fetched again from GitHub.

### 5.4 Local storage rule

SQLite is strictly a disposable cache. Any future proposal to store project data locally outside that cache must first be documented in this plan with the reason, the data ownership model, the security implications, a backup/export path and a migration path, and it must be explicitly approved. Silent local state is not allowed.

### 5.5 SQLite cache

SQLite remains the local store because it is compact, transactional, inspectable and already chosen. Alternatives considered:

| Option | Assessment |
|---|---|
| SQLite | Selected: ACID, single file, no server, excellent tooling, ideal disposable cache. |
| LiteDB | Viable embedded store, but weaker migration and tooling story for a data model that will evolve. |
| SQL Server LocalDB | Too heavy and not cross-platform. |
| JSON files | Insufficient for indexed queries, transactional updates and conflict bookkeeping. |

Implementation details:

- Database file: `app.getPath('userData')/bpt-cache.db` (different per operating system).
- SQLite access: Node's built-in `node:sqlite` in the Electron main process; no native database module.
- Schema migrations are versioned SQL scripts applied at startup.
- WAL mode and foreign keys are enabled.
- No tokens or secrets are stored in the database.
- Timestamps are stored in UTC.

Initial cached entities:

| Entity | Main fields |
|---|---|
| `Repository` | Id, Owner, Name, GitHub repository id, IsActive, LastSyncedAtUtc |
| `RepositoryCapabilities` | RepositoryId, IssueTypes, IssueFields, IssueStatuses, LastSyncedAtUtc |
| `Task` | Id, RepositoryId, IssueNumber, GitHubIssueId, Title, Body, GitHubState, AuthorLogin, CreatedAtUtc, UpdatedAtUtc |
| `TaskMetadata` | TaskId, IssueType, Effort, Priority, Status, UpdatedAtUtc (values fetched from GitHub) |
| `TaskComment` | Id, TaskId, GitHubCommentId, AuthorLogin, Body, Kind, MarkerStatus, IsCanonical, GitHubCreatedAtUtc, GitHubUpdatedAtUtc |
| `Setting` | Key, Value |

`RepositoryId + IssueNumber` uniquely identifies a Task. `GitHubCommentId` uniquely identifies a cached comment.

### 5.6 Synchronization rules

- Selecting a repository fetches its issues (open and closed) and the account's issue type, field and status definitions. Items returned by the GitHub issues endpoint that are not issues are ignored.
- Opening a Task fetches the issue and all its comments. Comments are paginated.
- GitHub writes happen before local cache updates. If the remote write fails, the local cache is not advanced and the error is shown.
- Type, Effort, Priority and status are written through their native GitHub mechanisms before the cache is updated.
- GitHub's issue update replaces the complete issue-field value set. Before saving metadata, the application reads the current values and merges Priority and Effort into that set so unrelated fields, such as dates, are preserved.
- Offline mode is read-only. A clear banner explains that writes require connectivity; whenever cached data is shown because GitHub could not be reached, the application labels it as cached.
- Before saving a typed block, the application re-fetches the target issue or comment. If its `updated_at` differs from the cached value, the save is blocked and the user chooses between reloading or overwriting.
- The canonical comment for a type is the one carrying a valid marker. If several markers of the same type exist, the block is shown as ambiguous and cannot be edited until the user resolves it.
- Comments without a marker are classified as `comment`. Comments with an unknown or malformed marker are never overwritten and are displayed with a warning.
- The application never rewrites or deletes a comment it cannot positively identify as a canonical block.

The typed comment marker remains the one agreed for the README. Typed comments start with a visible Markdown heading matching their BPT block title, followed by the hidden marker. BPT hides both in its block view. New markers include a hidden notice that identifies them as BPT (branch-per-task-scm) block markers and warns against manual edits, for example:

```markdown
### Implementation

<!-- bpt:comment {"schema":1,"kind":"implementation"}
This hidden comment is a BPT (branch-per-task-scm) block marker. Do not edit this comment manually. -->

Implementation notes.
```

Markers from earlier BPT versions remain valid; the next save rewrites the comment in the current layout and adds the notice. The Description uses the GitHub issue body and needs no marker. One canonical block per type is maintained; `comment` is the only type allowed to have multiple entries.

## 6. Task model

### 6.1 Identity and naming

- A Task is always a GitHub issue. Its canonical identity is `owner/repo#number`.
- The UI displays the issue number as `#NNNN`, with at least four digits, and shows the Task title without the managed title prefix.
- The GitHub issue title begins with the visible identifier `#NNNN · `. The remaining title is free-form and does not contain an issue-type or state prefix; those are shown as separate controls.
- BPT manages the title prefix: it strips any existing managed prefix from its own title display, re-applies it when a Task title is created or edited, and normalizes titles when a repository is loaded. The issue body does not contain hidden task-number metadata.
- GitHub assigns the number. The number is never generated or recycled by the application.
- Branch naming is outside the MVP and will be defined with the future branch and local-repository work.
- Imported issues that lack a required issue type or required issue field are marked incomplete and cannot reach a closing status until the missing values are filled.

### 6.2 Mandatory metadata and status

The application enforces GitHub-native values:

| Field | GitHub source |
|---|---|
| Type | Issue type |
| Effort | Issue field `Effort` |
| Priority | Issue field `Priority` |
| State | Issue status |

The available values are the ones defined in GitHub. Type, Effort, and Priority are mandatory; new Tasks must also choose an explicit open Status. Imported issues missing mandatory metadata are marked incomplete and cannot move to a closing status until it is filled. No silent local defaults are applied.

Moving an open Task to `Done`, `Not planned`, or `Duplicate` requires Description, Implementation, and Integration Tests. `Duplicate` additionally requires selecting another Task from the current repository. Unit Tests are recommended but not blocking; Resolution and Proposal are optional. Metadata edits on an already closed Task do not repeat the required-block check.

`Draft` and the other status values in this plan are the current GitHub names; they are not a second local state model.

## 7. User interface

The application follows the GitHub Desktop visual language: a compact top toolbar, a left sidebar with the repository context and Task list, a main content pane, Octicons, neutral surfaces, a blue accent and support for light and dark themes. It uses its own name, icon and branding.

### 7.1 Wireframe

```text
+--------------------------------------------------------------------------------------------+
| BPT SCM   Repository: owner/repo   Signed in as @user   [Refresh] [Settings]              |
+---------------------------+----------------------------------------------------------------+
| [Search...]  [+ New Task] | #142  Retry checkout safely                                    |
| Filter: Type / Status     | [bug]  Effort High  Priority High  Status In progress        |
|                           | [Edit metadata]                                                |
+---------------------------+----------------------------------------------------------------+
| #142  Retry checkout...   | DESCRIPTION                         Required      [Edit]         |
| #131  Audit imports       | ...                                                            |
| #118  Sign webhooks       | PROPOSAL                            Optional      [Add]          |
|                           | ...                                                            |
|                           | IMPLEMENTATION                      Required      [Edit]         |
|                           | ...                                                            |
|                           | RESOLUTION                          Optional      [Add]          |
|                           | ...                                                            |
|                           | UNIT TESTS                          Recommended   [Edit]         |
|                           | ...                                                            |
|                           | INTEGRATION TESTS                   Required      [Edit]         |
|                           | ...                                                            |
|                           | PROBLEMS                            Optional      [Add]          |
|                           | ...                                                            |
|                           | COMMENTS                            Chronological [Add comment]  |
|                           | @alice  2 hours ago  ...                                      |
+---------------------------+----------------------------------------------------------------+
```

### 7.2 Layout and behavior

- **Main menu:** a GitHub menu with sign-in, sign-out, repository selection, the Native metadata probe window, and a clear-local-cache action, alongside the standard platform menus.
- **Top bar:** product mark, active repository with a private/public lock indicator, signed-in account, refresh and settings. The repository control opens a repository selection dialog.
- **Task list:** search, status and type filters, and the New Task action. Each entry shows `#NNNN`, the unprefixed title, type and status.
- **Task header:** issue number as `#NNNN`, title without the managed prefix, and GitHub-native Type, Effort, Priority and Status, with an Edit metadata action.
- **Typed blocks:** always shown in the README order: Description, Proposal, Implementation, Resolution, Unit Tests, Integration Tests, Problems. Missing optional blocks show an Add action; missing required blocks show a Required notice. Each existing block has one Edit action.
- **Comments:** a chronological stream of plain comments and comments of kind `comment`. Marked blocks are not repeated there unless their marker is invalid or ambiguous.
- **Editor:** opens from an Add/Edit action, with Markdown source and rendered preview. Save writes to GitHub first, then updates the local cache.
- **New Task dialog:** Title without the managed prefix, Type, Effort, Priority, GitHub status and Description. The selectors are populated from the repository's GitHub definitions. BPT adds `#NNNN · ` to the GitHub title after GitHub assigns the number. The Description becomes the GitHub issue body. Other typed blocks are added from the Task screen.
- **Required-block feedback:** explains which blocks are missing when a status change is blocked.
- **Connection states:** signed out, connected, offline/read-only, token expired and sync-conflict are explicit states, not silent failures.
- **Appearance:** both light and dark themes are supported. A theme preference in Settings offers **System**, **Light** and **Dark**. **System** follows the operating system's current appearance and updates when it changes. The selected preference is stored locally.

### 7.3 Interaction rules

- Closing a Task with unsaved changes asks for confirmation.
- Required metadata and block validation run before GitHub writes whenever they affect Task status.
- The UI never constructs marker text by hand; the parser and block service produce the canonical marker. The application stores typed-block markers at the beginning of their comments, preceded by a Markdown heading with the block title, and hides both in its own block view. Legacy comments with markers at the end remain readable and are rewritten on the next save. Generated markers include the BPT hidden-comment notice.
- Untrusted Markdown is rendered safely with DOMPurify; remote navigation and script execution are blocked.
- The window uses native platform conventions while keeping the GitHub Desktop-like interior layout.

## 8. AI relationship and evolution

### 8.1 AI handoff in the MVP

The MVP uses an **AI handoff**, not a direct AI provider integration.

1. The user opens a Task and chooses **Copy AI brief**.
2. The application builds a self-contained brief from the Task metadata, all typed blocks in the fixed order, and the comment stream. The brief asks the external coding agent to implement the described Task in its own environment.
3. The user runs the brief with their chosen AI coding agent. The agent may change code outside the application and returns a structured result.
4. The user pastes the structured result into **Import AI response**.
5. The application validates the result, shows a per-block preview, and only writes the blocks the user explicitly accepts.

The application never receives code patches and never executes repository operations. It writes only the text the user accepts into typed comments.

Proposed response envelope:

```json
{
  "schema": 1,
  "implementation": "Markdown text",
  "resolution": "Markdown text",
  "unit_tests": "Markdown text",
  "integration_tests": "Markdown text",
  "problems": "Markdown text"
}
```

All properties except `schema` are optional and may be absent. Invalid or unknown fields are rejected with a clear message. Description and Proposal remain human-edited in the MVP.

### 8.2 Planned evolution

The handoff is an intermediate step. The intended evolution is:

- the application communicates with an AI provider or coding agent directly;
- the AI carries out the implementation work in the repository working directory;
- the application may download a local copy of the repository and let the AI work on that copy on the user's computer.

That evolution requires repository content operations (clone/fetch, branches, files and commits), which are deliberately absent from the MVP. The current design must not block it: the AI interface stays behind a service boundary, the GitHub gateway keeps issue/comment and future repository operations separate, and the comment model remains independent of how implementation is executed. The evolution will be specified as a separate block when it is scheduled.

## 9. Work plan

The order is risk-first: authentication, GitHub's native issue features and the cross-platform shell are proven before investing in the final UI.

| Phase | Main work | Exit criterion |
|---|---|---|
| 0 — Skeleton | Create the Electron Forge + TypeScript + React solution; set strict TypeScript, linting, test projects and packaging configuration; replace the .NET-focused ignore rules with Node/Electron rules. | The empty Electron shell starts on the development machine and `npm test` runs. |
| 0.5 — Unit-test runner | Build a standalone Electron test-runner application with its own results window, packaged executable and headless CLI mode. F5 inside the runner executes the unit-test suite and displays pass/fail results. It must not require VS Code or an external test UI. | The packaged runner opens without VS Code; F5 runs the unit tests and shows their results on screen; CLI mode reports results and returns the correct exit status. |
| 1 — Authentication and GitHub probe | Use the registered OAuth App for device flow; implement login, `safeStorage` token protection, refresh-token renewal and sign-out; probe the selected repository's native issue types, issue fields and issue statuses; build a minimal window that lists current issues/comments. | A real GitHub account signs in and current comments are visible; the native metadata capabilities are confirmed. |
| 2 — Local cache | Add `node:sqlite`, versioned schema migrations, cache entities and the initial synchronization service. | Cached issues/comments survive a restart; clearing the cache is safe; no secret is present in the database. |
| 3 — Main Task UI and typed comments | Build the GitHub Desktop-like shell, Task list, Task screen, block order, Markdown editor/preview, plain comments and canonical block editing. | All block types can be managed through the UI; GitHub round-trips and ordering tests pass. |
| 4 — Native metadata and status | New Task dialog, issue creation, mandatory Type/Effort/Priority from GitHub, native status transitions, guards and imported-issue handling. | A Task can be created and closed only under the agreed GitHub-native rules. |
| 5 — AI handoff | Build the brief, import validation, diff preview and selective application. | A sample AI response can be imported and accepted without touching repository content. |
| 6 — Hardening and cross-platform packaging | Handle conflicts, offline/read-only mode, pagination, rate limits, token expiry, ambiguous markers and error states; configure CI on Windows, macOS and Linux; run E2E tests. | The acceptance checklist passes on all three platforms. |
| 7 — User tests and model validation | Run the scenarios in Section 10 with 2–3 users across the target platforms; collect feedback and decide on model changes. | Feedback report and model decision log are complete. |
| 8 — Delivery | Fix agreed issues, build native packages, update README and usage instructions, tag the release. | Signed-off packages for Windows, macOS and Linux and v0.1.0 are available. |

No calendar dates are committed in this draft. Estimate Phase 1 first, then plan the remaining phases using actual capacity.

## 10. Tests and validation

### Automated tests

- Marker parser: valid marker, plain comment, unknown kind, malformed marker, duplicated marker and marker inside a code block.
- Block ordering and canonical-block selection.
- Mandatory GitHub metadata and required-block validation.
- Status mapping and required-block guards.
- Synchronization against a fake GitHub gateway, including a remote edit conflict.
- SQLite cache migration, restart persistence and cache-clear recovery.
- Import validation of AI responses, including missing, extra and non-string fields.

### Contract tests

Run against a dedicated sandbox repository:

- create an issue and read it back;
- set and read the native issue type, Priority, Effort and status;
- create, update and paginate comments;
- verify that markers survive a GitHub round-trip;
- verify that non-issue items returned by the API are ignored;
- verify behavior when a GitHub feature or value is unavailable.

### End-to-end tests

Playwright drives the Electron application on each target platform. It covers sign-in with a test account or a deterministic auth double, navigation, editing, validation messages, offline state and cache recovery.

### Acceptance scenarios

1. Sign in, select the repository from the top-bar repository dialog and display the comments of an existing issue. Confirm that the top bar shows the repository and its private/public lock.
2. Create a Task with GitHub-native Type, Effort and Priority and a Description.
3. Read the native metadata back from GitHub and confirm that clearing the local cache does not lose it.
4. Try to close a Task with a missing required block; confirm that the action is blocked with an explanation.
5. Edit a canonical block from the application; verify the marker and content on GitHub.
6. Edit a block on GitHub, then try to save from the application; confirm the conflict is shown.
7. Add a plain comment from GitHub and from the application; confirm both appear in chronological order.
8. Copy an AI brief, import a valid response, reject a malformed one and accept only selected blocks.
9. Disconnect the network and confirm cached content is readable while writes are disabled.
10. Close and reopen the application; confirm the last selected repository opens automatically and that cache and metadata persist.
11. Run the smoke flow on Windows, macOS and Linux.
12. Switch between the **System**, **Light** and **Dark** theme preferences; confirm that **System** follows an operating-system appearance change and that the chosen preference persists after a restart.

### User testing and model validation

User tests use 2–3 participants, a sandbox repository and real Tasks of the supported types. Each participant performs the acceptance scenarios while the facilitator records time, errors and comments. At least one participant tests on a platform other than the primary development machine.

The validation must answer:

- Is the fixed block order understandable?
- Are the required/optional rules correct?
- Are GitHub-native Type, Effort, Priority and status clear and useful in the application?
- Is the GitHub Desktop-like visual language appropriate and usable on each platform?
- Is the AI handoff useful as an intermediate step?
- Does the app make the Task state clearer than GitHub alone?

Results are recorded in a short report and translated into a prioritized backlog. New comment types or new local state values are not added during the MVP unless needed to remove a blocker found in user testing.

## 11. Settled decisions, open details and risks

### Settled decisions

| Decision | Outcome |
|---|---|
| Platform | Windows, macOS and Linux from the start. |
| Stack | Electron, TypeScript and React, with GitHub Desktop as the technology and visual reference. |
| UI implementation | Our own React components and styles, inspired by GitHub Desktop; no copied GitHub Desktop source or assets. |
| GitHub login | OAuth Device Flow with OS-protected access and refresh tokens; scope `repo` for public and private repositories; no client secret embedded. |
| Task metadata | GitHub-native issue types, issue fields and issue statuses; no local source of truth. |
| Task identifier display | Issue numbers are shown as `#NNNN` with at least four digits. GitHub issue titles begin with `#NNNN · `; BPT shows the identifier separately and strips the prefix from its own title display. BPT adds the prefix on creation/edit and normalizes titles on repository load. The issue body does not carry the number as hidden metadata. |
| Task creation and closing | New Tasks require Title, Type, Effort, Priority, and an explicit open Status; editing metadata requires Title, Type, Effort, Priority, and Status. Imported issues missing mandatory metadata are marked incomplete. Moving an open Task to Done, Not planned, or Duplicate requires the mandatory metadata and the required blocks (Description, Implementation, Integration Tests). Duplicate also requires selecting another Task from the current repository. Metadata edits on an already closed Task do not repeat the required-block check. |
| Issue statuses | GitHub's fixed catalog; custom native statuses are not available. |
| Local data | Only the OAuth access and refresh tokens, minimal settings and a disposable SQLite cache; any change must be documented in this plan. |
| AI | Handoff for the MVP; direct communication and local repository work are the planned evolution. |

### Details still to settle

- Whether GitHub's fixed issue status catalog covers the workflow; if not, which GitHub-native field would represent extra states and how the deviation is documented.
- Packaging formats and code signing/notarization requirements per operating system.
- Whether the GitHub issue status preview must be enabled on the account before implementation.

### Main risks and mitigations

- **Public-preview API:** GitHub issue statuses are in public preview and may change; isolate them behind the GitHub gateway and test against the real API early.
- **Account-level definitions:** issue types and issue fields can be customized, while issue statuses are a fixed catalog; read definitions from GitHub and never hard-code a snapshot.
- **Electron footprint:** installers and memory use are larger than a native toolkit; accept this as the cost of the requested cross-platform, GitHub Desktop-like experience.
- **Cross-platform packaging:** test each operating system in CI; verify `node:sqlite`, `safeStorage` and native window behavior on macOS and Linux.
- **OAuth token expiry:** refresh access tokens and rotate refresh tokens against the real OAuth App in Phase 1; keep protected token storage behind `IAuthService`.
- **Scope creep into repository operations:** the MVP GitHub gateway contains no repository-content methods; the local-repository/AI evolution is a separate future block.
- **Silent overwrites:** always re-fetch before editing and present conflicts.
- **Malformed or duplicate markers:** never overwrite ambiguous content.
- **GitHub rate limits and network failures:** show actionable errors, cache reads and do not queue offline writes in the MVP.
- **Broad OAuth scope:** supporting private repositories requires the `repo` scope, which grants broader access than the MVP's issue and comment operations. Keep the token OS-protected and never expose it to the renderer.
- **Unsafe rendered content:** sanitize Markdown output with DOMPurify and block navigation in the renderer.
- **AI output quality:** treat every imported block as a suggestion requiring human acceptance.
- **Trademarks and attribution:** the UI is inspired by GitHub Desktop but implemented with our own code and assets. Use open-source libraries under their licenses; do not use GitHub logos, the Octocat or the GitHub Desktop identity. Any later reuse of GitHub Desktop code requires a documented decision and license review.

## 12. Delivery

The MVP delivery consists of:

- native packages or installers for Windows, macOS and Linux; the Windows artifact keeps the name `BPT.exe`;
- a short README section with installation, first sign-in and usage;
- the release tag `v0.1.0`;
- a demo using a sandbox repository;
- the user-testing and model-validation report;
- a known-limitations note covering read-only offline mode, the public preview status of GitHub issue statuses, the GitHub web interface not showing typed comments or hidden metadata, and the fact that direct AI integration is deferred.

## References

- [GitHub Desktop repository](https://github.com/desktop/desktop)
- [Issue types and fields are available for personal accounts](https://github.blog/changelog/2026-11-11-issue-types-and-fields-are-available-for-personal-accounts/)
- [Issue statuses and repository boards are in public preview](https://blog.github.com/changelog/2026-11-23-issue-statuses-and-repository-boards-are-in-public-preview/)
- [About issue statuses](https://docs.github.com/en/issues/tracking-your-work-with-issues/learning-about-issues/about-issue-statuses)
- [Managing issue fields](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/managing-issue-fields)
