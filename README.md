# Wandomize

Flip-a-coin on steroids. Live at <https://wandomize.me>.

Add lists of items, press Randomize, and get one random pick from each list. Use it to choose a meal, a film, a chore, or all three at once.

## Run it locally

The site is static files with no build step. The scripts are ES modules, so you must serve the files over HTTP. Opening `index.html` from disk does not work.

```sh
python3 -m http.server
```

Then open <http://localhost:8000>.

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html` | The page |
| `styles.css` | All styles |
| `src/store.js` | State, and persistence in `localStorage` |
| `src/view.js` | Rendering |
| `src/faq.js` | The FAQ accordion |
| `src/share.js` | Share links: lists packed into the address after `#l=` |
| `src/app.js` | Event wiring |
| `tests/` | Tests |
| `archive/legacy-v1/` | The old version, kept for reference |
| `logo.svg`, `favicon.svg`, `og.png` | Logo, icon and social preview image |
| `CNAME`, `.nojekyll` | GitHub Pages settings |

## Minified files

`index.html` and `styles.css` are minified and have no comments. `.prettierignore`, `.editorconfig` and `.vscode/settings.json` stop editors from reformatting them on save.

To change one, format a copy, edit it, and minify it again:

```sh
npx html-minifier-terser --collapse-whitespace --remove-comments --minify-css true --minify-js true --collapse-boolean-attributes --remove-script-type-attributes --use-short-doctype -o index.html index.html
npx lightningcss-cli --minify styles.css -o styles.css
```

Run the tests afterwards: they check the FAQ in `index.html`.

## Tests

Tests use the Node.js built-in test runner. There are no dependencies to install.

```sh
node --test
```

## Deployment

GitHub Pages serves the `main` branch. A push to `main` publishes the site. The `CNAME` file sets the custom domain, wandomize.me.

## Your data

Your lists stay in your browser's `localStorage`. They are not sent to a server. If you clear the site data in your browser, the lists are deleted.

A share link holds the lists in the address itself, after `#l=`. Browsers do not send that part to any server. Anyone who has the link can read the lists. A link is a snapshot: later edits do not change it.

Visits are counted with [GoatCounter](https://www.goatcounter.com), which sets no cookies and does not see the lists.

## Credits

The logo lettering is drawn from the Bangers typeface by Vernon Adams, used under the SIL Open Font License 1.1.
