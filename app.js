const CATEGORIES = [
  'Artificial Intelligence',
  'Space Research',
  'Neurotechnology & Biotechnology',
  'Programming & Developer Tools',
  'Trading, Fintech & Markets',
  'Semiconductors, Hardware & Quantum',
  'Regulation, Policy & Big Tech',
];

const state = { stories: [], category: 'All', query: '' };
const $ = (sel) => document.querySelector(sel);

// Small DOM helper. All data is set via textContent, never innerHTML, so feed content cannot inject markup.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

function fmtDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function fmtTime(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

// Stable hue per category so each badge keeps its color.
function hueFor(str) {
  let h = 0;
  for (const ch of str) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

// Only allow http(s) links to be rendered as anchors.
function safeUrl(u) {
  try {
    const url = new URL(u);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function buildFilters() {
  const nav = $('#filters');
  nav.replaceChildren();
  for (const label of ['All', ...CATEGORIES]) {
    const btn = el('button', { type: 'button', className: 'pill', textContent: label });
    btn.setAttribute('aria-pressed', String(label === state.category));
    btn.addEventListener('click', () => {
      state.category = label;
      nav.querySelectorAll('.pill').forEach((p) => p.setAttribute('aria-pressed', String(p === btn)));
      render();
    });
    nav.append(btn);
  }
}

function card(story) {
  const href = safeUrl(story.source_url);
  const title = href
    ? el('a', { href, target: '_blank', rel: 'noopener noreferrer', textContent: story.title })
    : story.title;

  const article = el('article', { className: 'card' });
  article.style.setProperty('--h', hueFor(story.category));
  article.append(
    el('span', { className: 'badge', textContent: story.category }),
    el('h2', {}, title),
    el('p', { textContent: story.summary }),
    el('footer', {},
      el('span', { textContent: story.source_name }),
      el('time', { dateTime: story.published_at, textContent: fmtDate(story.published_at) })
    )
  );
  return article;
}

function render() {
  const q = state.query.trim().toLowerCase();
  const list = state.stories.filter((s) => {
    const inCategory = state.category === 'All' || s.category === state.category;
    const hay = `${s.title} ${s.summary} ${s.source_name} ${s.category}`.toLowerCase();
    return inCategory && (!q || hay.includes(q));
  });

  $('#grid').replaceChildren(...list.map(card));
  $('#count').textContent = `${list.length} of ${state.stories.length} stories`;
  $('#empty').hidden = list.length > 0;
}

function setupTheme() {
  $('#theme-toggle').addEventListener('click', () => {
    const root = document.documentElement;
    const isDark = root.dataset.theme
      ? root.dataset.theme === 'dark'
      : window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = isDark ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch {}
  });
}

async function load() {
  const refreshBtn = $('#refresh-btn');
  if (refreshBtn) refreshBtn.disabled = true;
  try {
    const res = await fetch(`data/news.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data.stories)) throw new Error('Unexpected news.json schema');

    state.stories = data.stories;
    $('#date-line').textContent = `${data.date_display} · Updated ${fmtTime(data.last_updated)}`;
    document.title = `${data.date_display} · Nevin's Daily Tech & Frontier Briefing`;
  } catch (err) {
    console.error(err);
    $('#date-line').textContent = "Couldn't load today's briefing. Please refresh in a moment.";
  } finally {
    if (refreshBtn) refreshBtn.disabled = false;
  }
  buildFilters();
  render();
}

$('#refresh-btn')?.addEventListener('click', () => load());

$('#search').addEventListener('input', (e) => {
  state.query = e.target.value;
  render();
});

setupTheme();
load();

function setupChat() {
  const toggle = $('#ai-chat-toggle');
  const panel = $('#ai-chat-panel');
  const closeBtn = $('#ai-chat-close');
  const keyBtn = $('#ai-key-btn');
  const keyBar = $('#ai-key-bar');
  const keyInput = $('#ai-key-input');
  const keySave = $('#ai-key-save');
  const messages = $('#ai-messages');
  const form = $('#ai-form');
  const input = $('#ai-input');

  const addMsg = (text, role) => {
    const node = el('div', { className: `ai-msg ${role}`, textContent: text });
    messages.append(node);
    messages.scrollTop = messages.scrollHeight;
    return node;
  };

  addMsg("Ask me to explain any story, compare topics, or find related news. Tap 🔑 to add a Gemini API key for full AI answers.", 'bot');

  const setOpen = (open) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) input.focus();
  };

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  closeBtn.addEventListener('click', () => setOpen(false));
  keyBtn.addEventListener('click', () => { keyBar.hidden = !keyBar.hidden; });

  keySave.addEventListener('click', () => {
    const val = keyInput.value.trim();
    try {
      if (val) localStorage.setItem('gemini_api_key', val);
      else localStorage.removeItem('gemini_api_key');
    } catch {}
    keyBar.hidden = true;
    addMsg(val ? 'Gemini API key saved locally.' : 'Gemini API key cleared.', 'bot');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    input.value = '';
    addMsg(q, 'user');

    let apiKey = '';
    try { apiKey = localStorage.getItem('gemini_api_key') || ''; } catch {}

    if (!apiKey) {
      const terms = q.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      const matches = state.stories
        .filter((s) => terms.some((t) => `${s.title} ${s.summary} ${s.category}`.toLowerCase().includes(t)))
        .slice(0, 3);
      if (matches.length) {
        addMsg(matches.map((m) => `• ${m.title} (${m.source_name})\n  ${m.summary}`).join('\n\n'), 'bot');
      } else {
        addMsg("No matching stories found in today's briefing. Tap 🔑 to add a Gemini API key for full AI explanations.", 'bot');
      }
      return;
    }

    const pending = addMsg('Thinking…', 'bot');
    try {
      const context = state.stories.slice(0, 25).map((s, i) => `${i + 1}. [${s.category}] ${s.title} (${s.source_name}): ${s.summary}`).join('\n');
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `You are a concise tech & frontier news assistant. Use today's stories below as context when relevant, and explain clearly.\n\nStories:\n${context}\n\nUser question: ${q}` }] }]
        })
      });
      const data = await res.json();
      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      pending.textContent = reply || data?.error?.message || 'No response from Gemini.';
    } catch (err) {
      pending.textContent = 'Failed to reach Gemini API.';
    }
  });
}

setupChat();
