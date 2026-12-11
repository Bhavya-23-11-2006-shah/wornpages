/**
 * Smoke test for the wornpages site. No dependencies.
 * Run from the repo root:  node tests/smoke.mjs
 * Exit code 0 = pass, 1 = fail.
 */
import { readFileSync, existsSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const html = readFileSync(new URL('index.html', root), 'utf8')
  .replace(/<!--[\s\S]*?-->/g, ''); // comments hold recipes with example markup

const fail = [];
const check = (ok, message) => { if (!ok) fail.push(message); };

// 1. Each poem page has the full structure
const articles = [...html.matchAll(/<article class="poem-page ([^"]*)" id="([^"]+)" data-tag="([^"]+)"([\s\S]*?)<\/article>/g)];
check(articles.length >= 7, `expected at least 7 poem pages, found ${articles.length}`);

const ids = [];
const tags = [];
for (const [, pageClass, id, tag, body] of articles) {
  ids.push(id);
  tags.push(tag);
  check(/<h2 class="poem-title">[^<]+<\/h2>/.test(body), `${id}: missing poem title`);
  check(/<span class="poem-tag">\d\d \/ [a-z -]+<\/span>/.test(body), `${id}: missing poem tag`);
  const tools = (body.match(/tool-icon-btn/g) || []).length;
  check(tools === 4, `${id}: expected 4 tool buttons, found ${tools}`);
  check((body.match(/class="stanza"/g) || []).length > 0, `${id}: no stanzas`);
  check(/add-margin-note-form/.test(body), `${id}: missing margin note form`);
  check(/class="sig"/.test(body), `${id}: missing signature`);
  check(/page-[a-z]+/.test(pageClass), `${id}: missing page colour class`);
}

// 2. Ids are unique
const allIds = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
const dupes = allIds.filter((id, i) => allIds.indexOf(id) !== i);
check(dupes.length === 0, `duplicate ids: ${[...new Set(dupes)].join(', ')}`);

// 3. Every anchor link points at an existing id
const anchors = [...new Set([...html.matchAll(/href="#([^"]+)"/g)].map(m => m[1]))];
for (const anchor of anchors) {
  check(allIds.includes(anchor), `broken anchor: #${anchor}`);
}

// 4. Every filter pill has a matching poem tag
const pills = [...html.matchAll(/data-filter="([^"]+)"/g)].map(m => m[1]).filter(t => t !== 'all' && t !== 'fav');
for (const pill of pills) {
  check(tags.includes(pill), `filter pill "${pill}" has no poem with data-tag="${pill}"`);
}

// 5. Every poem has a pill and a footer link
for (const tag of tags) {
  check(pills.includes(tag), `poem tag "${tag}" has no filter pill`);
  check(html.includes(`href="#${ids[tags.indexOf(tag)]}">`), `poem "${ids[tags.indexOf(tag)]}" is missing from the footer links`);
}

// 6. Head / SEO essentials
check(/property="og:image" content="[^"]+"/.test(html), 'missing og:image');
check(/name="twitter:card"/.test(html), 'missing twitter:card');
check(/rel="canonical"/.test(html), 'missing canonical link');
check(/class="skip-link"/.test(html), 'missing skip link');
check(/<noscript><style>[^<]*\.poem-card[^<]*<\/style><\/noscript>/.test(html), 'poem cards are hidden when JavaScript is off');
check(html.includes(`${articles.length} Selected Poems`), `stats line does not say ${articles.length} poems`);

// 7. Files that Vercel serves
for (const file of ['robots.txt', 'sitemap.xml', '404.html', 'og-image.png', 'css/style.css', 'js/app.js', 'js/audio.js']) {
  check(existsSync(new URL(file, root)), `missing file: ${file}`);
}

// 8. No emoji-only buttons without an accessible name
const nameless = [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)]
  .filter(m => !m[1].trim() && !/aria-label|title=/.test(m[0]));
check(nameless.length === 0, `${nameless.length} buttons have no name`);

// 9. Every poem tag has an ambience mood, so the sound and the colours can follow the poem
const audio = readFileSync(new URL('js/audio.js', root), 'utf8');
const css = readFileSync(new URL('css/style.css', root), 'utf8');
for (const tag of tags) {
  check(new RegExp(`^  ${tag}: \\{`, 'm').test(audio), `no ambience mood for poem tag "${tag}" in js/audio.js`);
  check(css.includes(`body[data-mood="${tag}"]`), `no page colour for poem tag "${tag}" in css/style.css`);
}

if (fail.length) {
  console.error('SMOKE TEST FAILED');
  for (const line of fail) console.error(' - ' + line);
  process.exit(1);
}
console.log(`SMOKE TEST PASSED — ${articles.length} poems, ${allIds.length} ids, ${anchors.length} anchors, ${pills.length} pills`);
