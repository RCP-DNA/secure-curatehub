# Security notes CMS

> **Status: v0.1 public snapshot (early alpha / design stage).** The local CMS and the site skeleton
> work; publishing automation (Cloudflare deploy, X announcements, video generation) is designed but
> **not implemented yet**. Docs are in Japanese.

**One security topic in → a blog article, an X post, a note article and a YouTube script out.**

This repository is the production system behind a small Japanese security-notes site run by a
server administrator. The idea: a working engineer has plenty of real material (incidents handled,
hardening done, exam study for Japan's Registered Information Security Specialist), but turning
*one* topic into content for four different media is where the time goes. This project makes
that a single workflow, with AI agents drafting and a human approving every publication.

## Vision

```
topic / incident note ─▶ AI agent drafts on a branch ─▶ Pull Request ─▶ human review & merge
                                                                         │
       ┌──────────────────────────── local CMS (this repo) ──────────────┼───────────────────┐
       │ one article ID → 4 tabs: blog (Hugo Markdown) · X · note · YouTube script            │
       │ revision numbers, history backups, conflict detection                                │
       └──────────────────────────────────────────────────────────────────┼───────────────────┘
                                                                          ▼
   GitHub Actions: hugo build → Cloudflare Workers Static Assets → X API announcement (planned)
   note / YouTube: manual posting from prepared drafts (APIs not used by design; see docs)
```

Design principles (see `docs/`):

- Agents never publish on their own: every article goes through a PR approved by a human
- No confidential details: client names, environments, exploitable specifics are excluded by checklist
- Respect each platform's rules: no browser-automation posting on X; manual where no official API fits

## What works today (v0.1)

- **Hugo + Blowfish** site skeleton: list, article, categories, about, 404, one sample draft article
- **Local multi-media CMS** (`cms/`, Node.js 22+, zero dependencies):
  pick an article, edit the blog / X / note / YouTube drafts side by side, save to files
  (`content/posts/<id>/index.md`, `editorial/<id>/<channel>.json`) with revision checks,
  symlink/path-traversal protection and history backups under `.cms-state/`
- Tests for persistence and safety checks (`node --test`)

## Quick start

```bash
# CMS (http://localhost:1319/)
npm run cms
npm run test:cms

# Site preview (Hugo extended 0.169+, theme not vendored)
git clone --depth 1 https://github.com/nunocoracao/blowfish.git themes/blowfish
./scripts/preview-site.sh     # http://localhost:1313/ including drafts
hugo                          # production build into public/
```

## Docs (Japanese)

| File | Content |
| --- | --- |
| `docs/project-overview.md` | Goals, requirements R1–R12, decision log, roadmap |
| `docs/requirements.md` | Functional / non-functional requirements |
| `docs/design.md` | Architecture, Cloudflare, CI/CD, secrets handling |
| `docs/multimedia-cms-design.md` | 4-media CMS design, NoLang video, what stays manual and why |
| `docs/cms-implementation.md` | What the CMS implements today |
| `docs/setup.md`, `docs/operations.md` | Setup and editorial operations |

## Roadmap

1. Git/PR approval flow for agent-drafted articles
2. Cloudflare Workers deploy via GitHub Actions
3. X announcement on successful deploy (official API)
4. YouTube script → video pipeline (NoLang), Grok-assisted drafting and fact-checking

## License

Code: MIT — see `LICENSE`. Article content © RCP-DNA. Built by RCP-DNA / Quadmoon.
Theme: [Blowfish](https://github.com/nunocoracao/blowfish) (MIT), not included.
