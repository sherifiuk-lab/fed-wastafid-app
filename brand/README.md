# Brand: Fed Wastafid

**Mark:** a white gift on WhatsApp-bright green, with three sparks on each side: open it and you get a gift.
Drawn from the owner's artwork (2026-12) as a vector, so it stays sharp at every size.

| File                                                 | Use                                                                                                              |
| ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `icon-circle.svg`                                    | Main icon, a green circle as in the original artwork (browser tab, desktop install, home-screen icon on the web) |
| `icon-full.svg`                                      | Full-bleed square (maskable PWA icon, iOS, store listings)                                                       |
| `icon-foreground.svg` / `icon-background.svg`        | Android adaptive icon layers (foreground inside the 66/108 safe circle)                                          |
| `mark-white.svg`                                     | The white gift alone, for green backgrounds (launch screen)                                                      |
| `play-store-512.png`                                 | Google Play listing icon (512×512, no transparency)                                                              |
| `logo-horizontal.png` / `logo-stacked.png`           | Logo with name and tagline, for light backgrounds                                                                |
| `logo-horizontal-dark.png` / `logo-stacked-dark.png` | Same, for dark backgrounds                                                                                       |

Colours: icon green `#2DEB45 → #0CC13A → #039636`, WhatsApp green `#25D366` for buttons,
header `#008069` (WhatsApp's app bar), white. The app's animated intro
(`src/features/intro/Intro.tsx`) draws the same mark with the same geometry.

Name font in the logo images: Cairo ExtraBold (SIL Open Font License). The app itself keeps
the phone's system font (HANDOFF §2.1); the font lives only inside these images.

Regenerating the native icons and splash screens after changing `assets/`:

```bash
npx @capacitor/assets@4 generate --android --ios
```
