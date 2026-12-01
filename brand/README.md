# Brand: Fed Wastafid

**Idea:** a gift whose bow branches out into three gold coins: you share with your friends,
your circle grows, and you earn points and gifts.

| File                                                 | Use                                                                                 |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `icon-full.svg`                                      | Master icon, full-bleed square (maskable, iOS, stores)                              |
| `icon-rounded.svg`                                   | Rounded-square icon with transparent corners (browser tab, desktop install, header) |
| `icon-foreground.svg` / `icon-background.svg`        | Android adaptive icon layers (foreground stays inside the 66/108 safe circle)       |
| `play-store-512.png`                                 | Google Play listing icon (512×512, no transparency)                                 |
| `logo-horizontal.png` / `logo-stacked.png`           | Logo with name and tagline, for light backgrounds                                   |
| `logo-horizontal-dark.png` / `logo-stacked-dark.png` | Same, for dark backgrounds                                                          |

Colours: green `#00B386 → #005E4C` (app `#008069`), gold `#FFD54F → #F2A600`, white.
Name font in the logo images: Cairo ExtraBold (SIL Open Font License). The app itself keeps
the phone's system font (HANDOFF §2.1); the font lives only inside these images.

Regenerating the native icons and splash screens after changing `assets/`:

```bash
npx @capacitor/assets@4 generate --android --ios
```
