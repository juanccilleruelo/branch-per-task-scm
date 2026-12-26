# AI Collaboration Guide

This guide defines how AI assistants and the people working with them operate in this repository. It applies to every AI tool, regardless of vendor or interface, and it governs the AI-related material kept under `.ai/`.

## Language

**The product and all resulting artifacts are written in English, regardless of the language used in conversations with AI assistants.**

Conversations are not artifacts. People may discuss a task with an AI assistant in any language, and the assistant may reply in that language. Anything that becomes part of the product, repository, or project record is written in English.

### Artifacts covered

- source code, identifiers, comments, and docstrings;
- tests, fixtures, and test data;
- commit messages, branch names, tags, and release names;
- issues, pull requests, review comments, and release notes;
- documentation, design notes, architecture decisions, and changelogs;
- user-facing text such as UI labels, CLI output, and error messages;
- text embedded in diagrams, images, and presentations;
- AI-facing material: prompts, instructions, skills, evaluations, and notes stored in this repository.

### Exceptions

Proper names, product names, and verbatim quotations from external sources may retain their original language. The surrounding text remains English.

### Precedence

A conversation in another language, or a request for an artifact in another language, does not override this rule. The language rule changes only by editing this document.

## Legacy artifacts

The rule applies to new and modified artifacts. If a non-English artifact predating this guide is discovered, treat it as legacy and migrate it to English when it is next substantially revised or as a dedicated migration task.

## Development guidance

The current product and implementation decisions are maintained in [the MVP plan](../doc/MVP-Plan.md) and the [README](../README.md). Update those documents when a decision changes.

- The application is cross-platform from the start: Windows, macOS and Linux.
- The UI may be inspired by GitHub Desktop, but it must be built with our own code and assets. Do not copy GitHub Desktop source code or assets; use open-source libraries such as Octicons or Primer design tokens under their own licenses, and never use GitHub logos or trademarks.
- GitHub is the system of record for project data. Use GitHub-native issue types, issue fields and issue statuses. SQLite is only a disposable cache. The only non-GitHub project data allowed locally are the authentication token, protected by the operating system, and minimal UI settings.
- Any proposal to store project data locally, or to rely on functionality not backed by GitHub, must first be documented in the MVP plan with the reason, data ownership, security, backup/export and migration implications.
- At the time of writing, GitHub issue statuses are a fixed GitHub catalog and cannot be extended with custom issue statuses. If the workflow needs more states, use a separate GitHub-native construct and document the deviation.
- AI integration in the MVP is a handoff. Direct AI communication and local repository work are planned evolutions and require a documented extension of scope.

## Relationship to skills

This guide is always-on, repository-wide policy, not a task-specific skill. Skills, prompts, and workflows for particular jobs may be added under `.ai/`; they must be written in English and must refer to this guide rather than restate its rules. The root `AGENTS.md` exposes this guide to AI tools that support repository-level agent instructions.

## Adding guidance

New AI-related rules and references belong under `.ai/`. Update this guide rather than scattering policy across tool-specific files, and keep all added material in English.
