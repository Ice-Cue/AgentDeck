# Shared memory

All AI tools in AgentDeck (Claude Code, Codex, pi, Antigravity …) share this directory. Claude Code loads it automatically; the others read this file at the start of every session.

One file per fact with frontmatter (`name`, `description`, `metadata.type`: user | feedback | project | reference) and one line here:
`- [Title](file.md) — short description`

## Entries
