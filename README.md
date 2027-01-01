# Portable Static Portfolio Framework

**A zero-build, JSON-configured static developer portfolio and client-side browser-utility framework backed by the GitHub API.**

Fork the repository, edit a single `portfolio.config.json` file, and deploy straight to Cloudflare Pages, GitHub Pages, Netlify, or any static host—getting a shared site shell, live GitHub repository integration, a video showcase, and a modular directory of privacy-first browser tools without touching core framework code.

---

## Why Portable Static Portfolio Framework?

- **Modern portfolio templates overcomplicate static sites** — heavy SSG pipelines, CMS backends, and fragile dependency trees break just to publish a personal site.
- **Adding standalone web utilities usually means duplicating chrome** — headers, sidebars, footers, and themes drift out of sync across subpages.
- **Online utility websites upload your files to mystery servers** — everyday PDF, image, and privacy-audit tools should run locally in the browser.
- **This framework stays 100% static and modular** — one JSON config drives your identity, navigation, videos, and per-tool layouts with pre-compiled Tailwind CSS ready to deploy out of the box.

---

## Key Features

- **Single-File Centralized Configuration** — Control site metadata, GitHub username, navigation links, social profiles, video showcase entries, and registered tools from `portfolio.config.json`.
- **Dynamic Shared Shell with 8 Layout Modes** — Reusable header, sidebar profile card, and footer injected across pages, with independent boolean layout controls (`header`, `sidebar`, `footer`) per tool.
- **Built-In Client-Side Utility Suite** — Ships with browser-based tools including **Local PDF Studio**, **Image Tool**, **SEO Generator**, **Security Audit Studio**, **Privacy Test**, **Tunnel Test Tool**, **Allow Copy-Paste Tester**, **Auto Complete Test Suite**, **Zero Hour** (cybersecurity escape room), and **BlackBox Shell** (CLI diagnostic workbench).
- **Live GitHub API Integration & Video Showcase** — Automatically renders your GitHub avatar, bio, and repositories alongside a configurable project video showcase page (`videos/`).
- **Zero-Build Deployment with Optional Tailwind CLI** — Pure HTML, CSS, and vanilla JavaScript with pre-compiled production CSS (`css/tailwind-output.css`) and portable relative paths for root or subdirectory hosting.
- **Optional Serverless Worker Extensions** — Keeps the core site 100% static while supporting optional Cloudflare Workers or Pages Functions (such as `functions/api/gpc-status.js` or `sitegrade-worker`) when server-side header audits are needed.

---

## Platforms & Components

| Component | Path | What It Does |
|---|---|---|
| **Core Framework & Config** | `portfolio.config.json`, `js/framework.js` | Loads site metadata, builds the shared header/sidebar/footer shell, and powers dynamic navigation and GitHub data. |
| **Browser Tools Directory** | `tools/*` | Modular client-side utilities (PDF Studio, Image Tool, SEO Generator, Security Audit, Privacy Test, Tunnel Test, Zero Hour, BlackBox Shell, etc.). |
| **Games Directory** | `games/`, `add-game.ps1` | Clean card catalog driven by `portfolio.config.json` linking each game to its own dedicated site and platform pages. |
| **Video Showcase** | `videos/` | Filterable project video gallery driven by `portfolio.config.json` and `videos/videos-data.js`. |
| **Optional Edge Functions** | `functions/`, `tools/site-grade/sitegrade-worker/` | Optional Cloudflare Pages Functions / Workers for HTTP header and GPC inspection. |

---

## How It Works

1. **Configure One JSON File** — Update your site name, description, GitHub username, navigation, and tool entries in `portfolio.config.json`.
2. **Add Custom Tools Without Editing Core Code** — Copy `tools/example-tool/`, include `../../js/framework.js`, and register the tool path and layout booleans in `portfolio.config.json`.
3. **Customize Styles Optionally** — Ship immediately with the included minified Tailwind output, or run `npm run watch:css` when editing utility classes.
4. **Deploy Anywhere Static** — Push to Cloudflare Pages, GitHub Pages, Netlify, Vercel, or any static HTTP server with zero backend runtime required.

---

## Privacy & Security

- **Client-Side Tool Execution** — Utilities like Local PDF Studio and Image Tool process files directly in browser memory—documents and images never leave your device.
- **Zero Backend Database or Tracking Lock-In** — Pure static hosting with no server-side user database or mandatory analytics.
- **Dedicated Privacy & Security Audit Tools** — Includes interactive suites for testing WebRTC leaks, browser fingerprinting, content blocking, and Global Privacy Control (GPC).
- **Open & Inspectable** — Licensed under GPL-3.0 with plain HTML, CSS, and vanilla JavaScript.

---

## How It Compares

| Capability | Typical Developer Portfolio Templates | Portable Static Portfolio Framework |
|---|---|---|
| **Build & Hosting Requirements** | Node SSG build pipelines or CMS servers | Zero-build static HTML/CSS/JS ready for any host |
| **Adding Interactive Tools** | Hardcoded pages & duplicated layouts | Register in `portfolio.config.json` with per-tool layout toggles |
| **Included Browser Utilities** | None | 10+ local-first privacy, PDF, image, SEO & security tools |
| **Subdirectory Portability** | Often breaks outside root `/` | Portable relative paths for custom domains or project pages |

---

## Quick Start

### 1. Configure
Fork the repository, open `portfolio.config.json`, and customize your identity:

```json
{
  "site": {
    "name": "YourName",
    "title": "YourName — Software Developer Portfolio",
    "description": "Building open-source software and tools.",
    "author": "YourName"
  },
  "github": {
    "username": "your-github-username"
  }
}
```

### 2. Deploy
Deploy the repository directly as static files to **Cloudflare Pages**, **GitHub Pages**, **Netlify**, **Vercel**, or any static HTTP server.

---

## Local Development & Tailwind CSS Setup

If you are modifying utility styles or building new tools that use Tailwind CSS:

```bash
npm install
npm run build:css    # Compile minified production CSS
npm run watch:css    # Watch mode for live re-compilation
```

---

## Creating a New Tool & Layout Controls

1. Copy `/tools/example-tool/` to `/tools/my-tool/`.
2. Reference `<script src="../../js/framework.js"></script>` (and optionally `<link rel="stylesheet" href="../../css/tailwind-output.css" />`) in `index.html`.
3. Add an entry to the `tools` array in `portfolio.config.json` with independent layout flags (`header`, `sidebar`, `footer` — all 8 boolean combinations are supported):

```json
{
  "id": "my-tool",
  "name": "My New Tool",
  "description": "A description of what my tool does.",
  "path": "tools/my-tool/index.html",
  "icon": "im im-wrench",
  "category": "Utilities",
  "enabled": true,
  "githubUrl": "https://github.com/your-username/my-tool",
  "layout": {
    "header": true,
    "sidebar": false,
    "footer": true
  }
}
```

---

## License

Original project materials are licensed under the **GNU General Public License v3.0**. See [LICENSE](LICENSE) for details. Third-party components remain under their respective licenses.
