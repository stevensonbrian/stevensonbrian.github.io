# Brian Stevenson — interactive portfolio

> **Editing the text?** Everything the site says is in [`content/profile.yaml`](content/profile.yaml) (your content) and [`content/site.yaml`](content/site.yaml) (buttons, hints, headings and labels). See [EDITING.md](EDITING.md).

An interactive pixel-art portfolio: a window seat (10A) in a Boeing 787-9 premium-economy cabin, on a Phoenix → Los Angeles → Manila trip, somewhere over the Pacific on the second leg.

Built with Three.js, TypeScript, Vite and custom GLSL. The scene renders at a low internal resolution (about 640×360), then scales up by whole pixels. A plain-HTML version of the portfolio is always available for recruiters at `/portfolio/`.

## Develop

```bash
npm install
npm run dev
```

- `npm run typecheck`: TypeScript checks
- `npm run build`: production build into `dist/`
- `npm run preview`: serve the production build locally

Useful URL options:

- `?res=300`: fixed internal resolution (200–720 lines). This turns off automatic quality scaling.
- `/#pf-projects` (any section): open the portfolio at that section. The portfolio opens first anyway, framed over the laptop.
- `/#cabin`: start in the seat instead of on the portfolio.

## Editing the portfolio

Portfolio content lives in **`content/profile.yaml`** and interface wording in **`content/site.yaml`** (see [EDITING.md](EDITING.md)). The in-cabin overlay, the static `/portfolio/` page, the no-JavaScript fallback and the print layout are all generated from them.

To publish the résumé PDF:

1. Put it at `public/Brian_Stevenson_Resume.pdf`.
2. Set `resume: url:` in `content/profile.yaml` to `Brian_Stevenson_Resume.pdf`.

The top-bar "Resume" link then opens the PDF instead of the résumé section.

## Deploy (GitHub Pages)

`.github/workflows/deploy.yml` builds the site and publishes it on every push to `main`. One-time setup in the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

The build uses relative paths (`base: './'`), so it works at a user site root (`username.github.io`) or under a project path.

## Controls

Look around: drag, swipe or arrow keys. Lean: scroll, pinch or W/S. Reset: Esc/Home. Portfolio: click the laptop or press Enter. Shortcuts: L reading light, M sound, T tray, F flight map, [ and ] window tint.

## Layout

| Path | Contents |
| --- | --- |
| `src/scene/` | cabin, seats, window/exterior, lighting, materials, laptop and tray, seatback screens, tray choreography |
| `src/render/` | pixel pipeline (SSAO, outlines, bloom, palette quantisation, crisp screen insets), adaptive quality |
| `src/controls/`, `src/interact/` | seated camera rig, pointer/touch/keyboard input |
| `src/ui/`, `src/content/` | HUD icons, portfolio renderer and content |
| `src/audio/` | synthesised cabin ambience (off by default) |
