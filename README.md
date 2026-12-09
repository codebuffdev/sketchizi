# Debanjan Sinha — portfolio (working copy)

A one-page portfolio rebuilt from the live site at
https://debanjan-portfolio.onrender.com (originally React 19 + Vite), with these changes:

- Looping ink videos play behind the work tiles (65% opacity, slow crossfade between three tints).
- Filters, tile counters, nav numbers, the rotated "Curious by nature" stamp and the dead arrows on the approach list are removed.
- One muted text grey (`--muted: #605f59`), and no text smaller than 11px.
- Hover transitions name their properties instead of using `transition: all`.
- Alt text describes what each image shows.

It is plain HTML, CSS and JavaScript. There's no build step and no dependencies.

## Run it

Open `index.html` in a browser, or serve the folder so video and smooth scrolling behave like production:

```bash
npx serve .            # or: python3 -m http.server 8000
```

## Structure

```
index.html              markup for every section; project tiles and modal are rendered by JS
css/styles.css          all styles, in page order; mobile rules are in the @media (width<=700px) block at the end
js/main.js              projects data, tile rendering, modal, mobile menu, copy-email, background video control
assets/img/             project images (currently Unsplash placeholders, see TODO)
assets/video/           ink-red.mp4, ink-blue.mp4, ink-ochre.mp4 (~650 KB each, 30 s loops)
tools/make-ink-variants.sh   rebuilds the three videos from tools/source/ with ffmpeg
tools/source/           original Mixkit clip the videos are made from
```

## Where things live

| To change | Edit |
|---|---|
| Project titles, years, descriptions, images, alt text | `projects` array at the top of `js/main.js` |
| "What I like to work on" list | `approach` array in `js/main.js` |
| Colours | `:root` and section rules in `css/styles.css`. Ground `#f4f2ed`, ink `#20211f`, muted `#605f59`, hairlines `#d9d6ce`, accent `#d7f36a` |
| Type | DM Sans (text and display), Playfair Display italic (one accent word per headline), DM Mono (labels). All loaded from Google Fonts in `index.html` |
| Background video opacity | `.bg-frame video.on { opacity: .65 }` in `css/styles.css` |
| Crossfade timing | `setInterval(..., 11000)` in `js/main.js`, fade length in `.bg-frame video { transition: opacity 2.4s }` |
| Which area the video covers | `layoutBg()` in `js/main.js` (starts 300px above the first tile row, ends 260px below the top of the strip under the tiles) |

### How the background video works

`.work-bg` is absolutely positioned inside `#work` and sized by `layoutBg()`. Inside it, `.bg-frame` is
`position: sticky; height: 100vh`, so the video fills the viewport and stays put while the tiles scroll over it.
A tall eased `mask-image` fades the layer in and out at both ends, and `mix-blend-mode: multiply` makes the clip's
white background melt into the off-white page.

Videos play only while the section is on screen (IntersectionObserver) and pause when the tab is hidden.
They stay paused for anyone with `prefers-reduced-motion: reduce`. The "Pause background" button in the strip
under the tiles toggles them.

**Don't put `overflow: hidden` back on `.site-shell`.** It breaks `position: sticky` (the video frame and the top bar).
`overflow: clip` gives the same clipping without that problem.

## TODO before going live

- [ ] **Real project images.** All six in `assets/img/` are Unsplash stand-ins from the original site. Swap in real work. The coloured block behind each tile (`tone` in the data) tints images through `mix-blend-mode: multiply`.
- [ ] **Email.** `debanjan.sinha@example.com` is a placeholder in `index.html` (the button and the mailto link) and in `js/main.js` (copy-to-clipboard). Delete the "Replace this placeholder…" note after.
- [ ] **LinkedIn / Behance.** The links point at the sites' home pages. Add the real profile URLs.
- [ ] **CV link.** None exists yet. A top-bar link next to Contact is the obvious place.
- [ ] **Case studies.** Projects 02–06 open a "Case study content" placeholder in the modal (`openModal()` in `js/main.js`).
- [ ] **Dhatu PDF.** The modal links to `https://debanjan-portfolio.onrender.com/dhatu-brand-design.pdf`. If this folder replaces the live site, put the PDF in the project and point `LIVE` at your own domain, or restore the original inline `<iframe>` viewer.
- [ ] **Generic copy.** Headlines like "Designing with intent" and "Let's make something matter" could sit on any portfolio. Worth replacing with lines specific to the work.
- [ ] **Text over the video.** The grey project subtitles ("Editorial · Information design") get hard to read where the red ink sits behind them. Either lower the video opacity, give `.project-meta` a soft off-white backing, or keep the video out from under the captions.
- [ ] **Favicon and social meta** (`og:image`, description) aren't set.

## Porting back into the React/Vite app

The original is a single `App` component, so the changes map over directly:

1. Copy `css/styles.css` over the app's stylesheet (Tailwind's base layer is folded in at the top).
2. Add the `.work-bg` markup inside the work `<section>` and move `layoutBg()`, the IntersectionObserver and the crossfade into a `useEffect` with refs.
3. Put the videos in `public/` so paths stay `/assets/video/...`.
4. Remove the filter state and buttons, and the `project-index` span.

## Credits

- Background footage: Mixkit clip #41999, "Texture of red ink in water on a white background", under the Mixkit Stock Video Free License
  (free for commercial and personal use, no attribution required). https://mixkit.co/license/#videoFree
  The blue and ochre versions are recoloured from the same clip.
- Placeholder photos: Unsplash (Unsplash License). These are meant to be replaced.
- Icons: inline SVG paths from Lucide (ISC License), same as the original site.
