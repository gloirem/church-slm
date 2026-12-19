# Public site design — "cinematic" theme

19 December 2026. Replaces "Warm Paper" on the PUBLIC website. The staff area keeps Warm Paper.

**Brief from the owner.** The first public site was "not beautiful": too pale, photos too small, the
black-and-white hero flat, too much text, generic. Direction chosen: bold and cinematic — a full-screen
photograph with a large white headline, dark sections, big imagery — steered by a reference he supplied
(a dark, premium speaker site: warm charcoal, tan-gold accent, heavy white sans-serif headline with a
word in the accent colour, alternating photo-and-text sections). The reference set mood, palette family
and rhythm only: no layout, photo, logo or text of it is used.

## Palette

Warm charcoal, never pure black or navy. Contrast figures are WCAG 2.x ratios computed with
`contrastRatio()` (`src/lib/tenant/theme.ts`).

| Role | Hex | Measured |
|---|---|---|
| Page (dark) | `#262422` | — |
| Raised surface (cards, alternate sections) | `#312E2B` | — |
| Ink (footer, strip, scrims, overlays) | `#171614` | — |
| Text | `#F7F4EE` | 14.1 on page · 12.3 on raised |
| Secondary text | `#C6C0B5` | 8.6 on page · 7.5 on raised |
| Tertiary (icons, placeholders) | `#AAA398` | 5.4 on raised |
| Accent — gold | `#CFA665` | 6.9 on page · 6.0 on raised · 8.0 on ink |
| Primary — SLM crimson | `#A61C33` | white on it 7.4 |
| Light section page / card | `#F6F3EE` / `#FFFFFF` | text `#1F1D1A` 15.2 · secondary `#5C554D` 6.6 |
| Accent on light (derived) | `#7E653E` | 5.0 on light page · 5.5 on white |

**Church identity versus the reference.** SLM's own palette (its former stylesheet: crimson `#A61C33`
— the letters of the logo — charcoal `#151515`, white) fits the mood but not the role: crimson as TEXT on
charcoal reaches about 2:1 and fails. So the two are split by job, the way the church's own posters
already do (gold lettering and crimson panels on dark brown): **gold is the text accent** (kickers,
section headlines, the accented word of the hero, links on dark), **crimson is the action colour** (every
primary button, date blocks, the mission numerals on light). The gold is also the dove of the logo.

## Type

| Role | Face | Licence |
|---|---|---|
| Headlines | **Bricolage Grotesque** variable (weight, width, optical size), set at 800, width 90 % | SIL OFL 1.1 |
| Text and interface | Inter variable (unchanged) | SIL OFL 1.1 |
| Staff-area headings | Source Serif 4 (unchanged; no longer preloaded, so public pages never download it) | SIL OFL 1.1 |

Bricolage Grotesque was drawn in France (Mathieu Triay) and covers French fully (é è ê ë à â ç î ï ô ù û ü
œ æ, capitals included); it has the weight of the church's poster lettering without being a stock
geometric. Both faces are self-hosted by `next/font` at build time: no request to a font service.
Scale: `text-poster` (48 → 96 px, hero, verse, closing call), `text-title` (32 → 56 px, section and page
titles), then the existing scale. Section headlines are upper case, like the church's posters; body
text never is. The hero accents the closing word of the church's own headline (`splitHeadline`): for
SLM, "Un lieu pour rencontrer **Dieu**".

## Layout principles

1. **A photograph opens every page.** Homepage: full-viewport hero. Every other page: a photo band
   carrying the title (`PublicPage`), then the content. The header lies over it.
2. **Photo leads, text follows.** Homepage sections are a headline, one or two sentences and one action;
   the full texts live one click away (about, departments, messages, events). No content was removed.
3. **Rhythm.** Dark page → light section (mission) → photo band (verse) → raised dark (pastors) → dark
   (departments) → photo (latest message) → light (agenda) → dark (magazine) → photo (closing call).
4. **Signature moves.** Left-aligned poster headlines; crimson date blocks; large numerals for the four
   commitments; department tiles that are photographs with the name on them (one large tile when the
   count allows); a justified-row gallery mosaic; a gold corner frame behind the pastors' portrait.
5. **Left-weighted scrims.** Text sits bottom-left on the dense part; the right of the photograph stays open.

## Scrims — measured, not guessed

`scrim-hero`, `scrim-band`, `scrim-text` (globals.css) are fixed recipes. Method (script kept outside
the repository; rerun after changing a scrim or a photo): with the text made transparent, screenshot
the exact box of each line of text, take the **brightest pixel** as the background and compare it with
the text colour. 26 texts over photographs × 390 px and 1440 px on the production build: **all ≥ 4.5:1,
lowest 5.4:1**. Hero: headline 13.3 (both widths), its gold word 6.3 (390) / 5.9 (1440), kicker 14.7 / 14.4,
message 12.1 / 12.5, outline button 18.1 / 17.7. Page-band titles 7.8 – 12.9, intros 12.8 – 15.9, gold
kickers 5.4 – 6.6; tile titles 14.9, tile kickers 6.2; gallery captions 14.9. The first recipes failed
(gold kicker 1.9, gold word 3.2) and were darkened; on phones the hero photograph therefore shows clear
only above the text. Photo tiles carry their scrim on the text block itself, so it is always as tall as
the text.

## Motion

One orchestrated moment: on load the hero photograph settles from 108 % to 100 % (9 s) while the lines of
text rise in, 110 ms apart; page bands reuse the text rise. Otherwise motion only answers the visitor:
tiles zoom slightly on hover or focus, the mobile menu fades in. The header turns solid on scroll with a
CSS scroll-linked animation (always solid where that is unsupported). No carousel, no autoplay, nothing
moves by itself after load. `prefers-reduced-motion` removes the settle and the rises. JavaScript added:
an Escape-key handler in the existing menu component (first-load JS +0.1 kB).

## Theming model (multi-church)

- **Tokens, not per-component themes.** The public layout carries `theme-cinematic` or `theme-paper`;
  the class re-points the neutral scale, the accent and the link colour (globals.css). Components are
  written once against tokens. `surface-light` / `surface-dark` flip one section; `on-photo` marks text
  over a photograph. "paper" is the same site on light surfaces.
- **Per church, in the database:** `brand_primary`, `brand_accent`, logo and homepage photo (public
  profile, editable in the CMS), and the section `appearance` of `website_sections`:
  `{ theme, photos: { vision, mission, band, message, closing }, headers: { <route>: media id } }`.
  A page without its own header photo uses the homepage photo.
- **Derived, never hand-picked:** hover and soft tints of the primary; the accent darkened until it reads
  on light surfaces and lightened until it reads on dark ones (`brandCssVars`, unit-tested at 4.5:1).
- **No photographs yet?** Every frame falls back to `photo-fallback`: the church's two colours as light
  on charcoal with a fine diagonal grain, and numerals on department tiles. Checked with the demo church.

## Images

Stored once at their largest served size (hero and bands 1400 px, tiles 800 px), delivered by
`next/image` per screen: hero 41 kB at phone width (62 kB at 1920), tiles 8 – 37 kB at 384 px (17 – 60 kB at 640 px). One
preloaded image per page; the rest lazy. INTERIM static files, as documented in DEVELOPMENT_STATUS.md.
