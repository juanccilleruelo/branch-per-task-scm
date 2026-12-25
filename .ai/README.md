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

## Relationship to skills

This guide is always-on, repository-wide policy, not a task-specific skill. Skills, prompts, and workflows for particular jobs may be added under `.ai/`; they must be written in English and must refer to this guide rather than restate its rules. The root `AGENTS.md` exposes this guide to AI tools that support repository-level agent instructions.

## Adding guidance

New AI-related rules and references belong under `.ai/`. Update this guide rather than scattering policy across tool-specific files, and keep all added material in English.
