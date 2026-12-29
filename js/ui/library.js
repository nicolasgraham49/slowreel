// library.js - [Ambient Max] Dec 28, 2026. The shared instrument browser: families, search (name /
// family / blurb / tags / preset names), favorites (star, persisted per device in localStorage - like
// chord keys, favorites belong to the device, not the tape). Used by the desktop Sound tab and the
// "+ Instrument" picker so the two can never drift apart again. The search input lives OUTSIDE the
// re-rendered list, so typing never loses focus or scroll.
import { S, instGroups } from './state.js?v=14';
import { h } from './controls.js?v=14';
import { TRACK_COLORS } from './sample-project.js?v=14';

const FAV_KEY = 'slowreel:favorites';
let favCache = null;
export function favorites() {
  if (favCache) return favCache;
  try { favCache = new Set(JSON.parse(localStorage.getItem(FAV_KEY) || '[]')); }
  catch (e) { favCache = new Set(); }
  return favCache;
}
export function isFavorite(id) { return favorites().has(id); }
export function toggleFavorite(id) {
  const f = favorites();
  if (f.has(id)) f.delete(id); else f.add(id);
  try { localStorage.setItem(FAV_KEY, JSON.stringify([...f])); } catch (e) { }
  return f.has(id);
}

// search/fav-filter state survives pane re-renders (the Sound tab rebuilds on every project edit)
const view = { query: '', favOnly: false };

function haystack(d, family) {
  return [d.name, family, d.blurb || '', ...(d.tags || []), ...(d.presets || []).map(p => p.name)]
    .join(' ').toLowerCase();
}

/**
 * createLibrary({ idPrefix, currentId: () => id|null, onPick: def => void, compact })
 * -> element with search + favorites filter + family sections of instrument cartridges.
 */
export function createLibrary({ idPrefix = 'inst', currentId = () => null, onPick, compact = false } = {}) {
  const list = h('div', { class: 'lib-list', 'data-scroll': '' });
  const search = h('input', {
    class: 'txt lib-search', type: 'search', placeholder: 'Search sounds… (felt, choir, dark, rain)',
    'aria-label': 'Search instruments', value: view.query, autocomplete: 'off',
  });
  const favBtn = h('button', {
    class: 'key sm lib-fav-toggle', type: 'button', 'aria-pressed': String(view.favOnly),
    title: 'Show only your starred sounds',
  }, '★ Favorites');
  favBtn.onclick = () => { view.favOnly = !view.favOnly; favBtn.setAttribute('aria-pressed', String(view.favOnly)); renderList(); };
  search.addEventListener('input', () => { view.query = search.value; renderList(); });
  search.addEventListener('keydown', e => e.stopPropagation());

  function renderList() {
    const q = view.query.trim().toLowerCase();
    const favs = favorites();
    const cur = currentId();
    list.textContent = '';
    let ci = 0, shown = 0;
    const groups = instGroups()
      .map(g => ({ label: g.label, items: g.items.filter(d =>
        (!view.favOnly || favs.has(d.id)) && (!q || haystack(d, g.label).includes(q))) }))
      .filter(g => g.items.length);
    // Favorites pinned first when not filtering/searching (his most-reached sounds, one tap away)
    if (!view.favOnly && !q && favs.size) {
      const favItems = (S.engine?.instruments || []).filter(d => favs.has(d.id));
      if (favItems.length) groups.unshift({ label: '★ Favorites', items: favItems });
    }
    for (const g of groups) {
      const grid = h('div', { class: 'cartridges', role: 'group', 'aria-label': g.label + ' instruments' });
      for (const d of g.items) {
        shown++;
        const star = h('button', {
          class: 'lib-star' + (favs.has(d.id) ? ' on' : ''), type: 'button',
          'aria-pressed': String(favs.has(d.id)),
          'aria-label': (favs.has(d.id) ? 'Unstar ' : 'Star ') + d.name,
          title: favs.has(d.id) ? 'Starred - tap to unstar' : 'Star this sound',
          text: favs.has(d.id) ? '★' : '☆',
        });
        star.onclick = e => { e.stopPropagation(); toggleFavorite(d.id); renderList(); };
        const cart = h('button', {
          class: 'key cart lib-cart', type: 'button', id: `${idPrefix}-${d.id}`,
          'aria-pressed': String(d.id === cur),
          style: { '--c': TRACK_COLORS[ci++ % TRACK_COLORS.length] },
          title: d.blurb ? `${d.name} - ${d.blurb}` : d.name,
          onclick: () => onPick?.(d),
        }, h('span', { class: 'sw' }),
          h('span', { class: 'lib-cart-main' },
            h('span', { class: 'lib-cart-name', text: d.name }),
            (!compact && d.blurb) ? h('span', { class: 'lib-cart-blurb', text: d.blurb }) : null));
        grid.append(h('div', { class: 'lib-cell' }, cart, star));
      }
      list.append(h('div', { class: 'lib-group' }, h('span', { class: 'label', text: g.label }), grid));
    }
    if (!shown) {
      list.append(h('p', { class: 'lib-empty', text: view.favOnly && !favs.size
        ? 'No starred sounds yet. Tap the ☆ on any sound to keep it here.'
        : `Nothing matches “${view.query}”. Try felt, choir, dark, rain, bell…` }));
    }
  }
  renderList();
  const el = h('div', { class: 'library' },
    h('div', { class: 'lib-tools' }, search, favBtn), list);
  el._renderList = renderList;
  return el;
}
