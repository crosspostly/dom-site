# DOM — clubika.online

Site of the DOM web studio. Two languages, one page each: `index.html` (English) and `ru/index.html` (Russian).

Static: no build step, no dependencies. Fonts are self-hosted in `assets/fonts/` (Onest, Golos Text, JetBrains Mono) and declared in `assets/fonts.css`.

## Structure

- `index.html` — English page
- `ru/index.html` — Russian page
- `assets/site.css` — one stylesheet for both pages
- `assets/work/*.jpg` — screenshots of the four live sites, taken from the published pages
- `assets/fonts/` — self-hosted webfonts
- `CNAME` — custom domain for GitHub Pages

## Deploy

Hosted on GitHub Pages from `main`, custom domain `clubika.online` (apex A records point to GitHub Pages).
Update: `git add -A && git commit -m "update" && git push` — Pages rebuilds in about a minute.

## Editing the copy

Both pages are plain HTML; text sits directly in the markup. Prices and package contents live in the `#pricing` section of each file — change them in both languages.
