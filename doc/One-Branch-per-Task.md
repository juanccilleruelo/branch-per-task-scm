## Background: the Branch per Task pattern

The *Branch per Task* pattern has been explicitly documented since 1998, before Git existed. In *Streamed Lines: Branching Patterns for Parallel Software Development*, Brad Appleton, Stephen Berczuk, Ralph Cabrera, and Robert Orenstein identify it as pattern C2.

The basic idea is to isolate each development task in its own branch. This allows several developers to work in parallel without directly interfering with each other's code. Once a task is complete and tested, it can be integrated into the corresponding development line or handed over to the person responsible for that integration.

The pattern also warns of a fundamental problem: two changes that work correctly in isolation may prove incompatible when combined. Therefore, testing a task in isolation and testing a configuration that combines several tasks are different activities.

**Reference:** [Streamed Lines: Branching Patterns for Parallel Software Development — C2. Branch per Task (1998)](https://acme.bradapp.net/branching/branch-creation.html#BranchPerTask).

## Evolution of the pattern

### ClearCase UCM

ClearCase UCM relates development activities to the change sets that implement them, the development lines (*streams*), and the reference configurations (*baselines*). It supports selective delivery of activities, although dependencies between changes or baselines may constrain which activities can be integrated.

**Reference:** [IBM ClearCase UCM — deliver](https://www.ibm.com/docs/en/clearcase/11.0.0?topic=ucm-deliver).

### Plastic SCM

The Plastic SCM book devotes a chapter to the *One Task – One Branch* principle. It describes how to link tasks from a work-tracking system to their branches, add tests for the changes, review the code, validate the integration, and deploy the result.

**Reference:** [Version Control, DevOps and Agile Development with Plastic SCM — chapter One Task – One Branch](https://docs-plasticscm.azurewebsites.net/download/plasticscm-book#page=59).

## Proposal: bringing Branch per Task to a configuration management application

The goal is to build on the Branch per Task pattern and make it practical through a desktop tool that initially works with Git and GitHub.

The application is task-oriented, not merely repository-oriented. We organize Git and GitHub operations around the tasks and the product versions we want to build.

The proposed process is as follows:

1. Create the task from an issue and create its branch from an identified version.
2. Develop the task in its own branch and associate the unit tests that verify the changes introduced.
3. Explicitly select which tasks are to be included in the next release.
4. Check dependencies between tasks and run the relevant tests against the candidate configuration. Tests of an isolated branch do not replace tests of the combination that will be released.
5. Tag and publish the release, and associate its assets with that exact configuration.

The decision about which tasks are included in each release belongs to the integration owner, the **Forge Master**. If one task depends on another, that dependency must be visible before deciding which changes to integrate.

The application must support traceability between tasks, their branches, the associated tests, and the published versions.

## Product name

**BranchPerTask SCM**

*Task-Oriented Software Configuration Management*

The name combines the pattern's name with the product's domain: task-oriented software configuration management (*SCM*). It can be abbreviated as **BPT SCM**. The final choice and a commercial availability check for the trademark remain pending.

## Addendum: product and repository naming

The following names are agreed:

| Item | Name |
|---|---|
| Product name | Branch per Task SCM |
| GitHub repository name | `branch-per-task-scm` |
| Abbreviated internal identifier | `BPT_SCM` |
| Compiled product executable | `BPT.exe` |

The repository name keeps the words of the pattern so that people looking for information or tools for *Branch per Task*-based configuration management can find it, even if they do not yet know the product.

Proposed repository description:

> Task-oriented software configuration management for Git.

Proposed GitHub topics:

- `branch-per-task`
- `software-configuration-management`
- `release-management`
- `git`
- `unit-testing`
