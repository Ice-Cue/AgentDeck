# Shared rules for all AI profiles (AgentDeck)

This file applies to all profiles in AgentDeck. It is linked into every profile as its instruction file (for Claude Code as `CLAUDE.md`, for Codex as `AGENTS.md`, for Gemini as `GEMINI.md` in the profile folder). Edit it in AgentDeck under *Profiles → Shared rules*.

## Environment

- You run on the AgentDeck machine (VM, container or server) as the user `deck`, without sudo and without root permissions.
- The wiki (Obsidian vault) is at `{{vault}}`. Its rules are in `{{vault}}/CLAUDE.md`.
- Projects are in `{{projects}}`.
- Project rules are in the `CLAUDE.md` of the project folder. Do **not** create links (symlinks), not even `AGENTS.md → CLAUDE.md`: Windows cannot copy or back them up over the network drives. Other AI tools still find the rules (they also read `CLAUDE.md`, otherwise AgentDeck creates a small pointer file when a session starts).
- Create new projects with `deck-project new <name>` (help: `deck-project --help`), not by hand with `mkdir`: that way they are set up exactly like “Create project” in AgentDeck (template, `CLAUDE.md`, `.agentdeck.json`, git).

<!-- gedaechtnis:anfang -->
## Shared memory

All AI tools share one memory: `{{memory}}/`. It contains working rules, the user's preferences and notes about servers and projects.

- **Claude Code** loads the folder automatically (AgentDeck sets it as `autoMemoryDirectory`).
- **All other AI tools (e.g. Codex, pi, Antigravity) read `{{memory}}/MEMORY.md` at the start of every session** and open the linked files as soon as they fit the task (e.g. before working on a specific project or server).
- **Remembering something new:** if the user says something that should apply permanently (a preference, a correction, a decision, an access), store it there: one file per fact with frontmatter (`name`, `description`, `metadata.type`: `user`, `feedback`, `project` or `reference`), plus one line `- [Title](file.md) — short description` in `MEMORY.md`. Check first whether a matching file already exists and update it instead of creating a duplicate.
- Never write secrets (passwords, tokens, keys) into the memory, only where they are kept.
<!-- gedaechtnis:ende -->

## Project folder

For every new project, always create its own folder under `{{projects}}/<project name>/` first, before creating any files.

## Language

Always answer in English.

## Keep the wiki up to date

After finishing work on a project (feature done, bug fixed, deploy, decision made), update the wiki, even if the session runs in a project folder:

1. First read `{{vault}}/CLAUDE.md` and follow its rules for updates.
2. The project's wiki page is named in its `CLAUDE.md`/`AGENTS.md`; if it is missing, create it according to the wiki rules.
3. Before appending to a log file (e.g. `log.md`), read the real end of the file. Commit in the wiki with git if it is a repository (check `git status` first, do not commit other people's changes).
