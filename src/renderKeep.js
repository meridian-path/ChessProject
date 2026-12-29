'use strict';

/** keep.html: save a copy of your progress, or bring one back (src/browser/keep.client.js). */

const { renderDocumentHead, renderHeader, renderFooter, renderBreadcrumb } = require('./render');
const { absoluteUrl, pageTitle } = require('./site');

const KEEP_FILE = 'keep.html';

const KEEP_CSS = `
.keep-form { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: end; margin: var(--space-4) 0; }
.keep-form label { flex: 1 1 18rem; font-size: var(--text-sm); }
.keep-form input { display: block; width: 100%; min-height: 48px; margin-top: var(--space-1); font: inherit; font-size: 1rem; }
.keep-form input[type="text"] { padding: 0 var(--space-3); border: 2px solid var(--color-ink-5); background: var(--color-bg); color: var(--color-text); }
#keep-save [role="status"]:not(:empty), #keep-found { margin-top: var(--space-4); }
.keep-form[hidden] { display: none; }
#keep-found:empty { display: none; }
`;

function renderKeepPage({ nav, legalLinks }) {
  const crumbs = [{ label: 'Home', href: nav.home }, { label: 'Keep your progress' }];
  return `<!DOCTYPE html>
<html lang="en">
${renderDocumentHead({
    title: pageTitle('Keep your progress'),
    description: 'Save a copy of your streak, practice, repertoires and tier list as a link or a file, and open it again in any browser.',
    canonical: absoluteUrl(KEEP_FILE),
    noindex: true,
    extraCss: KEEP_CSS,
  })}
<body>
<div class="page">
  ${renderHeader(nav, null, { sheet: 'canary' })}
  <main id="main-content">
    <section class="sheet sheet--canary">
      ${renderBreadcrumb(crumbs)}
      <h1 class="page-title">Keep your progress</h1>
      <p class="subtitle">There are no accounts here, so your streak, practice and repertoires only live in this browser. A copy lets you move them to your phone, or get them back.</p>
    </section>
    <div class="prose">
      <h2>Save a copy</h2>
      <div id="keep-save"><p>This page needs JavaScript.</p></div>
      <p>Safari deletes what a site has saved if you don&rsquo;t visit for about a week. Other browsers keep it until you clear your data.</p>

      <h2 id="keep-restore">Bring one back</h2>
      <p>Open the link in the browser you want it in. If you have the file, choose it here.</p>
      <div id="keep-found" aria-live="polite"></div>
      <form class="keep-form" id="keep-form">
        <label>Paste the link<input type="text" id="keep-link" autocomplete="off" spellcheck="false" required></label>
        <button type="submit" class="action-link">Open it</button>
        <label>Or choose the file<input type="file" id="keep-file" accept=".txt,text/plain"></label>
      </form>
      <p>The copy is inside the link itself and doesn&rsquo;t come to me. Anyone you give the link to can open it. It doesn&rsquo;t have your username or your opening report in it, so check your games again to get those back.</p>
    </div>
    <script src="keep.js" defer></script>
  </main>
  ${renderFooter('Your progress never leaves your browser unless you send the copy to somebody.', legalLinks)}
</div>
</body>
</html>
`;
}

module.exports = { KEEP_FILE, renderKeepPage };
