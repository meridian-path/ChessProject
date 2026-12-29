'use strict';

/**
 * The page for keeping a copy of your progress and bringing one back.
 * Everything happens in the browser: the copy is in the part of the link after
 * the #, which browsers don't send anywhere. Nothing is added without a click.
 */

const { MAX_LINK, collect, describe, merge, pack, unpack } = require('../keepsake');
const { count } = require('./count');

const byId = (id) => document.getElementById(id);
const read = (key) => { try { return localStorage.getItem(key); } catch (err) { return null; } };

function listOf(lines) {
  const ul = document.createElement('ul');
  ul.append(...lines.map((line) => { const li = document.createElement('li'); li.textContent = line; return li; }));
  return ul;
}

function button(text, onclick, primary = false) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `action-link${primary ? ' action-link--primary' : ''}`;
  el.textContent = text;
  el.addEventListener('click', onclick);
  return el;
}

function row(...items) {
  const div = document.createElement('div');
  div.className = 'action-row';
  div.append(...items);
  return div;
}

function line(text) {
  const p = document.createElement('p');
  p.textContent = text;
  return p;
}

async function drawSave() {
  const box = byId('keep-save');
  const copy = collect(read);
  const lines = copy ? describe(copy) : [];
  if (lines.length === 0) {
    box.replaceChildren(line('There’s nothing to keep yet. Come back after you’ve played a daily five, practiced an opening or built a repertoire.'));
    return;
  }
  const link = `${window.location.origin}${window.location.pathname}#restore=${await pack(copy)}`;
  const said = line('');
  said.setAttribute('role', 'status');
  const buttons = [];
  if (link.length <= MAX_LINK) {
    buttons.push(button('Copy the link', async () => {
      count('save-made');
      try {
        await navigator.clipboard.writeText(link);
        said.textContent = 'Copied. Send it to yourself, or keep it with your bookmarks.';
      } catch (err) {
        said.textContent = 'Your browser wouldn’t let me copy it. Use the file.';
      }
    }, true));
  }
  buttons.push(button('Download a file', () => {
    count('save-made');
    const url = URL.createObjectURL(new Blob([link], { type: 'text/plain' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `repertoire-builder-${new Date().toLocaleDateString('en-CA')}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }, buttons.length === 0));
  box.replaceChildren(line('This browser has:'), listOf(lines), row(...buttons), said);
}

function offer(copy) {
  const box = byId('keep-found');
  const lines = copy ? describe(copy) : [];
  if (lines.length === 0) {
    box.replaceChildren(line('I can’t find any saved progress in that. The link may have been cut short.'));
    return;
  }
  box.replaceChildren(line('This copy has:'), listOf(lines), line('Adding it won’t delete anything that’s already in this browser.'), row(button('Add it to this browser', () => {
    try {
      Object.entries(merge(read, copy)).forEach(([key, value]) => localStorage.setItem(key, value));
    } catch (err) {
      box.replaceChildren(line('This browser wouldn’t save it. It may be full, or in private mode.'));
      return;
    }
    count('save-opened');
    window.history.replaceState(null, '', window.location.pathname);
    const done = line('Done, it’s all here now.');
    done.setAttribute('tabindex', '-1');
    const go = (href, text) => { const a = document.createElement('a'); a.className = 'action-link'; a.href = href; a.textContent = text; return a; };
    box.replaceChildren(done, row(go('/drill.html', 'Practice'), go('/daily.html', 'Daily five'), go('/repertoire-builder.html', 'Your repertoires')));
    done.focus();
    drawSave();
  }, true)));
}

async function openLink() {
  if (window.location.hash.startsWith('#restore=')) {
    offer(await unpack(window.location.hash));
    byId('keep-restore').scrollIntoView({ block: 'start' });
  }
}

if (!window.CompressionStream) {
  byId('keep-save').replaceChildren(line('This browser is too old for this. You can still export a repertoire as a PGN file.'));
  byId('keep-form').hidden = true;
} else {
  drawSave();
  openLink();
  window.addEventListener('hashchange', openLink);
  byId('keep-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    offer(await unpack(byId('keep-link').value));
  });
  byId('keep-file').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (file && file.size < 5e6) offer(await unpack(await file.text()));
  });
}
