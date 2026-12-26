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

The application maintains typed content for each Task. The Description lives in the GitHub issue body; the other types are comments identified by a hidden marker. For example, `<!-- bpt:comment {"schema":1,"kind":"implementation"} -->`. Plain comments without a marker are treated as `comment`.

At this stage, the application does not modify repository content.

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
