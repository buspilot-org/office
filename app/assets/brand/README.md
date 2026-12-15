# Brand files

`colors.json` and `tokens.css` are copied unchanged from the private
`buspilot-org/brand` repository (`tokens/`). Don't edit them here: change
`tokens/colors.json` there, run its build script and copy both files again.
The icons in `public/` (`favicon.*`, `apple-touch-icon.png`, `icon-*.png`)
come from `icons/web/` and the fonts in `public/fonts/` from `fonts/web/` in the
same repository. The map markers in `public/markers/` (`stop`, `start`,
`destination`, `loop`, `route-arrow`) are copied unchanged from `markers/`.

`nuxt.config.ts` reads `colors.json` for the Vuetify themes. `tokens.css`
provides the same colours as `--bp-*` custom properties for custom CSS;
prefer Vuetify's theme colours where a component supports them.

`colors.json` and `tokens.css` are licensed under the AGPL, like the rest of
this repository. The Buspilot name, logo, icons and map markers in `public/` are all
rights reserved and used as trademarks; forks must replace them. The font is
licensed under the SIL Open Font License 1.1 (`public/fonts/OFL.txt`).
