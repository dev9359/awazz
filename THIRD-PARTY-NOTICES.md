# Third-party notices

Awaaz is GPL-3.0-or-later. It bundles the following, each under its own licence. All of it is served from the app itself: there are no calls to font or icon services, and no tracking.

| What | Used for | Licence |
|---|---|---|
| [Atkinson Hyperlegible Next](https://github.com/googlefonts/atkinson-hyperlegible-next) (Braille Institute), via Fontsource | Latin text | SIL Open Font Licence 1.1 |
| [Anek Devanagari](https://github.com/EkType/Anek) (Ek Type), via Fontsource | Hindi (Devanagari) text | SIL Open Font Licence 1.1 |
| [Lucide](https://lucide.dev) icons (`lucide-react`) | Line icons on buttons and tiles | ISC |
| React, Dexie, Workbox, Supabase JS, Vite | Application runtime and build | MIT / Apache-2.0 / ISC (see each package) |

## Ideas borrowed, not code

- The tinted-tile colour logic follows the accessible colour-scale approach of [Radix Colors](https://www.radix-ui.com/colors) (MIT). The app computes its own tints (`src/core/palette.ts`) so any colour a family chooses still meets contrast limits (text at least 9:1 on its tile, icons at least 4.6:1).
- shadcn/ui, Radix primitives and Tailwind were considered and not used: the tiles need a custom touch-confirm engine, and plain CSS variables keep the app small.
