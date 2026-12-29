'use strict';

/**
 * A repertoire written out the way a chess book does: numbered moves along a
 * row, and a step in wherever the other side has a choice. Every move is a
 * button that takes the board there.
 */

const { isMine } = require('../repertoireCoverage');

const samePath = (a, b) => a.length === b.length && a.every((uci, i) => uci === b[i]);

/**
 * @param {HTMLElement} rootEl
 * @param {{onJump:(path:string[]) => void, onRemove:(path:string[]) => void}} on
 */
function createTree(rootEl, { onJump, onRemove }) {
  const pathOf = (button) => button.dataset.path.split(' ');
  const buttons = () => [...rootEl.querySelectorAll('.rb-move')];

  function moveButton(uci, path, san, startsRow) {
    const ply = path.length - 1;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'rb-move';
    button.tabIndex = -1;
    button.dataset.path = path.join(' ');
    if (ply % 2 === 0 || startsRow) {
      const number = document.createElement('span');
      number.className = 'rb-num';
      number.textContent = `${ply / 2 + (ply % 2 ? 0.5 : 1)}${ply % 2 ? '…' : '. '}`;
      button.append(number);
    }
    button.append(san);
    return button;
  }

  /** One row: moves until the line ends or splits, then a list of the ways it goes on. */
  function row(start, path, sanAt, side) {
    const li = document.createElement('li');
    let node = start;
    let at = [...path, node.uci];
    let startsRow = true;
    for (;;) {
      li.append(moveButton(node.uci, at, sanAt(node, at), startsRow), ' ');
      startsRow = false;
      if (node.children.length !== 1) break;
      [node] = node.children;
      at = [...at, node.uci];
    }
    if (node.children.length > 1) {
      const here = at;
      const ul = document.createElement('ul');
      ul.append(...node.children.map((child) => row(child, here, sanAt, side)));
      li.append(ul);
    } else if (isMine(at, side)) {
      const todo = document.createElement('span');
      todo.className = 'rb-todo';
      todo.textContent = 'no answer yet';
      li.append(todo);
    }
    return li;
  }

  function mark(path) {
    const all = buttons();
    let current = null;
    for (const button of all) {
      const here = samePath(pathOf(button), path);
      if (here) {
        button.setAttribute('aria-current', 'true');
        current = button;
      }
    }
    if (all.length > 0) (current || all[0]).tabIndex = 0; // one Tab stop, then the arrow keys
  }

  rootEl.addEventListener('click', (event) => {
    const button = event.target.closest('.rb-move');
    if (button) onJump(pathOf(button));
  });

  // Left and right follow the line, up and down go through the moves as listed.
  rootEl.addEventListener('keydown', (event) => {
    const from = event.target.closest('.rb-move');
    if (!from) return;
    const all = buttons();
    const i = all.indexOf(from);
    const path = pathOf(from);
    const to = {
      ArrowDown: () => all[i + 1],
      ArrowUp: () => all[i - 1],
      ArrowRight: () => all.find((b) => pathOf(b).length === path.length + 1 && b.dataset.path.startsWith(`${from.dataset.path} `)),
      ArrowLeft: () => all.find((b) => b.dataset.path === path.slice(0, -1).join(' ')),
    }[event.key];
    if (to) {
      event.preventDefault();
      const next = to();
      if (!next) return;
      from.tabIndex = -1;
      next.tabIndex = 0;
      next.focus();
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      onRemove(path);
    }
  });

  return {
    /** @param {{root:object, side:string, path:string[], sanAt:(node:object, path:string[]) => string}} opts */
    draw({ root, side, path, sanAt }) {
      const focused = rootEl.contains(document.activeElement);
      rootEl.replaceChildren(...root.children.map((child) => row(child, [], sanAt, side)));
      mark(path);
      if (focused) {
        const again = rootEl.querySelector('.rb-move[tabindex="0"]');
        if (again) again.focus();
      }
    },
  };
}

module.exports = { createTree, samePath };
