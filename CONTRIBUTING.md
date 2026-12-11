# Contributing

Thank you. This project exists to help people who cannot afford paid communication tools.

- **Fixing or adding a language or phrases:** edit `src/locales/*.json` and `src/vocab/starter.ts`. Keep tile labels short, spoken sentences polite and complete. Run `npm test`: it checks that every phrase exists in every language.
- **Touch rules matter most.** `src/core/confirm.ts` decides when a tile speaks. If you change it, add tests in `confirm.test.ts` and explain the reason in the pull request. Test with real knuckle or palm taps if you can.
- **Keep it free and offline-first.** No paid services, no tracking, no required accounts.
- **Do not commit real personal data** (names, phone numbers, photos, keys). Use obviously fake examples.
- Run `npm run typecheck && npm test && npm run build` before opening a pull request.

By contributing you agree that your work is released under GPL-3.0-or-later.
