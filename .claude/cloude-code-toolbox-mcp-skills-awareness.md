# Claude Code ToolBox — MCP & Skills awareness

_Generated: 2026-12-11T09:36:25.555Z_

## How to use this report

- **Saved copy:** This file is **`.claude/cloude-code-toolbox-mcp-skills-awareness.md`** — refreshed whenever the toolbox runs an MCP & Skills scan (including on workspace open when auto-scan is enabled). It is meant for **Claude Code workspace context** together with `CLAUDE.md` (which gets a shorter replaceable summary when auto-merge is on).
- **MCP:** Lists **configured** servers from Claude Code config (`~/.claude.json` for user scope, `.mcp.json` for project scope). Use `/mcp` in the Claude Code panel to connect servers for your session.
- **Skills:** **On-disk** folders with `SKILL.md`. Claude Code does not auto-load them; attach `SKILL.md` or paths in chat when useful.
- **Task routing:** When the user’s request matches a server’s purpose (e.g. Confluence → Confluence/Atlassian MCP), prefer that **server id** from the tables below.

---

## MCP — workspace

Workspace `mcp.json` _(folder: PrintFlow)_

- **d:\projects rev\PrintFlow_Updated_Fixed\PrintFlow\.mcp.json** — _File missing_

_No active workspace servers in mcp.json._

## MCP — user profile

- **C:\Users\Ravi\.claude.json** — _File missing_

_No active user-scoped servers in mcp.json._

## Skills (local `SKILL.md` folders)

### Project-scoped

- **banner-design** — `d:\projects rev\PrintFlow_Updated_Fixed\PrintFlow\.agents\skills\banner-design`
  - Design banners for social media, ads, website heroes, creative assets, and print. Multiple art direction options with AI-generated visuals. Actions: design, create, generate banner. Platforms: Facebook, Twitter/X, Linked

- **brand** — `d:\projects rev\PrintFlow_Updated_Fixed\PrintFlow\.agents\skills\brand`
  - Brand voice, visual identity, messaging frameworks, asset management, brand consistency. Activate for branded content, tone of voice, marketing assets, brand compliance, style guides.

- **design** — `d:\projects rev\PrintFlow_Updated_Fixed\PrintFlow\.agents\skills\design`
  - Comprehensive design skill: brand identity, design tokens, UI styling, logo generation (55 styles, Gemini AI), corporate identity program (50 deliverables, CIP mockups), HTML presentations (Chart.js), banner design (22 s

- **design-system** — `d:\projects rev\PrintFlow_Updated_Fixed\PrintFlow\.agents\skills\design-system`
  - Token architecture, component specifications, and slide generation. Three-layer tokens (primitive→semantic→component), CSS variables, spacing/typography scales, component specs, strategic slide creation. Use for design t

- **frontend-design** — `d:\projects rev\PrintFlow_Updated_Fixed\PrintFlow\.agents\skills\frontend-design`
  - Guidance for distinctive, intentional visual design when building new UI or reshaping an existing one. Helps with aesthetic direction, typography, and making choices that don't read as templated defaults.

- **slides** — `d:\projects rev\PrintFlow_Updated_Fixed\PrintFlow\.agents\skills\slides`
  - Create strategic HTML presentations with Chart.js, design tokens, responsive layouts, copywriting formulas, and contextual slide strategies.

- **ui-styling** — `d:\projects rev\PrintFlow_Updated_Fixed\PrintFlow\.agents\skills\ui-styling`
  - Create beautiful, accessible user interfaces with shadcn/ui components (built on Radix UI + Tailwind), Tailwind CSS utility-first styling, and canvas-based visual designs. Use when building user interfaces, implementing 

- **ui-ux-pro-max** — `d:\projects rev\PrintFlow_Updated_Fixed\PrintFlow\.agents\skills\ui-ux-pro-max`
  - UI/UX design intelligence for web, mobile, and desktop. This skill should be used when designing, building, reviewing, or fixing interfaces, including pages, components, design systems, accessibility, interaction, respon

- **web-design-guidelines** — `d:\projects rev\PrintFlow_Updated_Fixed\PrintFlow\.agents\skills\web-design-guidelines`
  - Review UI code for Web Interface Guidelines compliance. Use when asked to "review my UI", "check accessibility", "audit design", "review UX", or "check my site against best practices".

### User-scoped

_None found._

---

## Suggested next steps

- **MCP:** Use this extension’s hub **MCP** tab, or `claude mcp list` in the terminal. In Claude Code, use `/mcp` to connect servers for the session.
- **Edit config:** Open `~/.claude.json` (user MCP) or `<workspace>/.mcp.json` (project MCP) via the extension commands.
- **Refresh this report:** run **Intelligence — scan MCP & Skills awareness** again after changing MCP config or adding skills.

_Report from Claude Code ToolBox extension._
