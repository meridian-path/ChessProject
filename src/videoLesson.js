'use strict';

/**
 * A video lesson with its creator's name. Ships as a plain link to YouTube;
 * src/browser/videoLessons.js turns it into a player on the page when
 * someone presses it, so nothing loads from YouTube before that.
 *
 * No requires and no Node APIs: the tier list's script builds the same block.
 */

const VIDEO_CSS = `
.video { max-width: 640px; }
.video-play { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--space-3); align-items: center; padding: var(--space-3); background: var(--color-ink-9); font: var(--weight-medium) var(--text-base)/1.35 var(--font-sans); text-decoration: none; overflow-wrap: break-word; }
.video a.video-play, .video a.video-play:hover { color: #F2F1EE; }
.video-play svg { display: block; width: 56px; height: 56px; }
.video-play:hover span { text-decoration: underline; }
.video iframe { display: block; width: 100%; aspect-ratio: 16 / 9; border: 0; background: var(--color-ink-9); }
.video .video-credit { margin: var(--space-2) 0 0; font-size: var(--text-sm); }
`;

const PLAY_ICON = '<svg viewBox="0 0 56 56" aria-hidden="true" focusable="false"><path fill="#FFEAB0" d="M0 0h56v56H0z"/><path fill="#141310" d="M20 14v28l24-14z"/></svg>';

function esc(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** @param {{id:string, title:string, channel:string, channelUrl:string, minutes:number}} video */
function videoHtml(video) {
  const watch = `https://www.youtube.com/watch?v=${esc(video.id)}`;
  const out = 'target="_blank" rel="noopener"';
  return `<div class="video"><a class="video-play" href="${watch}" data-video="${esc(video.id)}" ${out}>${PLAY_ICON}<span>${esc(video.title)}</span></a><p class="video-credit">Video by <a href="${esc(video.channelUrl)}" ${out}>${esc(video.channel)}</a>, ${Number(video.minutes)} min. <a href="${watch}" ${out}>Watch it on YouTube</a>.</p></div>`;
}

/** The section on an opening's page. Empty when it has no video. */
function lessonHtml(video) {
  return video ? `\n\n    <h2>Watch a lesson</h2>\n    ${videoHtml(video)}` : '';
}

module.exports = { VIDEO_CSS, videoHtml, lessonHtml };
