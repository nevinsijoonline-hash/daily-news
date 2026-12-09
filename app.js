const CATEGORIES = [
  'Artificial Intelligence',
  'Space Research',
  'Neurotechnology & Biotechnology',
  'Programming & Developer Tools',
  'Trading, Fintech & Markets',
  'Semiconductors, Hardware & Quantum',
  'Regulation, Policy & Big Tech',
];

const getSet = (key) => {
  try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { return new Set(); }
};
const saveSet = (key, set) => {
  try { localStorage.setItem(key, JSON.stringify([...set])); } catch {}
};

const state = {
  stories: [],
  category: 'All',
  source: 'All',
  query: '',
  unreadOnly: false,
  saved: getSet('saved_stories'),
  read: getSet('read_stories'),
  keywords: (() => { try { return JSON.parse(localStorage.getItem('highlight_keywords') || '[]'); } catch { return []; } })(),
  lastUpdated: '',
};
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
  for (const label of ['All', 'Saved', ...CATEGORIES]) {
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
  const id = story.source_url || story.title;
  const href = safeUrl(story.source_url);
  const titleEl = href
    ? el('a', { href, target: '_blank', rel: 'noopener noreferrer', textContent: story.title })
    : story.title;

  if (href && typeof titleEl !== 'string') {
    titleEl.addEventListener('click', () => {
      state.read.add(id);
      saveSet('read_stories', state.read);
      article.classList.add('is-read');
    });
  }

  const isSaved = state.saved.has(id);
  const saveBtn = el('button', { type: 'button', className: 'card-btn', textContent: isSaved ? '★ Saved' : '☆ Save' });
  saveBtn.setAttribute('aria-pressed', String(isSaved));
  saveBtn.addEventListener('click', () => {
    if (state.saved.has(id)) state.saved.delete(id);
    else state.saved.add(id);
    saveSet('saved_stories', state.saved);
    const nowSaved = state.saved.has(id);
    saveBtn.textContent = nowSaved ? '★ Saved' : '☆ Save';
    saveBtn.setAttribute('aria-pressed', String(nowSaved));
    if (state.category === 'Saved') render();
  });

  const shareBtn = el('button', { type: 'button', className: 'card-btn', textContent: '🔗 Copy' });
  shareBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(href || story.title);
      shareBtn.textContent = '✓ Copied';
      setTimeout(() => { shareBtn.textContent = '🔗 Copy'; }, 1400);
    } catch {}
  });

  const askBtn = el('button', { type: 'button', className: 'card-btn', textContent: '✨ Ask AI' });
  askBtn.addEventListener('click', () => {
    if (window.askAboutStory) window.askAboutStory(story);
  });

  const textHay = `${story.title} ${story.summary} ${story.source_name}`.toLowerCase();
  const isHighlighted = state.keywords.some((kw) => kw && textHay.includes(kw.toLowerCase()));
  const article = el('article', { className: `card${state.read.has(id) ? ' is-read' : ''}${isHighlighted ? ' is-highlighted' : ''}` });
  article.style.setProperty('--h', hueFor(story.category));
  article.append(
    el('span', { className: 'badge', textContent: story.category }),
    el('h2', {}, titleEl),
    el('p', { textContent: story.summary }),
    el('footer', {},
      el('span', { textContent: story.source_name }),
      el('time', { dateTime: story.published_at, textContent: fmtDate(story.published_at) })
    ),
    el('div', { className: 'card-actions' }, askBtn, saveBtn, shareBtn)
  );
  return article;
}

function getFilteredStories() {
  const q = state.query.trim().toLowerCase();
  return state.stories.filter((s) => {
    const id = s.source_url || s.title;
    const inCategory = state.category === 'All'
      || (state.category === 'Saved' ? state.saved.has(id) : s.category === state.category);
    const inSource = state.source === 'All' || s.source_name === state.source;
    const inUnread = !state.unreadOnly || !state.read.has(id);
    const hay = `${s.title} ${s.summary} ${s.source_name} ${s.category}`.toLowerCase();
    return inCategory && inSource && inUnread && (!q || hay.includes(q));
  });
}

function buildSourceFilter() {
  const sel = $('#source-filter');
  if (!sel) return;
  const sources = [...new Set(state.stories.map((s) => s.source_name).filter(Boolean))].sort();
  sel.replaceChildren(
    el('option', { value: 'All', textContent: 'All sources' }),
    ...sources.map((src) => el('option', { value: src, textContent: src }))
  );
  sel.value = sources.includes(state.source) ? state.source : 'All';
}

function render() {
  const list = getFilteredStories();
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
  if (refreshBtn) {
    refreshBtn.disabled = true;
    refreshBtn.classList.add('spinning');
  }
  try {
    const res = await fetch(`data/news.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!Array.isArray(data.stories)) throw new Error('Unexpected news.json schema');

    state.stories = data.stories;
    state.lastUpdated = data.last_updated || '';
    $('#date-line').textContent = `${data.date_display} · Updated ${fmtTime(data.last_updated)}`;
    document.title = `${data.date_display} · Nevin's Daily Tech & Frontier Briefing`;
  } catch (err) {
    console.error(err);
    $('#date-line').textContent = "Couldn't load today's briefing. Please refresh in a moment.";
  } finally {
    if (refreshBtn) {
      refreshBtn.disabled = false;
      refreshBtn.classList.remove('spinning');
    }
  }
  buildFilters();
  buildSourceFilter();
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

    const pending = addMsg('Thinking…', 'bot');
    const context = state.stories.slice(0, 25).map((s, i) => `${i + 1}. [${s.category}] ${s.title} (${s.source_name}): ${s.summary}`).join('\n');
    const prompt = `You are a concise tech & frontier news assistant. Use today's stories below as context when relevant, and explain clearly.\n\nStories:\n${context}\n\nUser question: ${q}`;

    try {
      if (apiKey) {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
        });
        const data = await res.json();
        pending.textContent = data?.candidates?.[0]?.content?.parts?.[0]?.text || data?.error?.message || 'No response from Gemini.';
      } else {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt })
        });
        const data = await res.json();
        pending.textContent = data?.reply || data?.error || 'No response from AI assistant.';
      }
    } catch {
      pending.textContent = 'Failed to reach AI assistant.';
    }
  });
}

setupChat();

$('#unread-toggle')?.addEventListener('click', (e) => {
  state.unreadOnly = !state.unreadOnly;
  e.currentTarget.setAttribute('aria-pressed', String(state.unreadOnly));
  render();
});

document.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (e.key === '/') {
    e.preventDefault();
    $('#search')?.focus();
  } else if (e.key === 'r' && !e.ctrlKey && !e.metaKey) {
    load();
  }
});

$('#tldr-btn')?.addEventListener('click', async (e) => {
  e.preventDefault();
  e.stopPropagation();
  const box = $('#tldr-box');
  const out = $('#tldr-content');
  const btn = e.currentTarget;
  box.open = true;

  const cacheKey = `tldr_${state.lastUpdated}`;
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) { out.textContent = cached; return; }
  } catch {}

  if (!state.stories.length) {
    out.textContent = 'Stories are still loading.';
    return;
  }

  btn.disabled = true;
  out.textContent = 'Generating Top 3 Takeaways…';
  const context = state.stories.slice(0, 20).map((s, i) => `${i + 1}. ${s.title}: ${s.summary}`).join('\n');
  const prompt = `Summarize the 3 most important takeaways from today's tech & frontier news in 3 concise bullet points:\n\n${context}`;

  try {
    let apiKey = '';
    try { apiKey = localStorage.getItem('gemini_api_key') || ''; } catch {}
    let text = '';
    if (apiKey) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      const data = await res.json();
      text = data?.candidates?.[0]?.content?.parts?.[0]?.text || data?.error?.message || '';
    } else {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt })
      });
      const data = await res.json();
      text = data?.reply || data?.error || '';
    }
    out.textContent = text || 'Could not generate summary.';
    if (text && state.lastUpdated) {
      try { localStorage.setItem(cacheKey, text); } catch {}
    }
  } catch {
    out.textContent = 'Failed to generate summary.';
  } finally {
    btn.disabled = false;
  }
});

window.askAboutStory = (story) => {
  const toggle = $('#ai-chat-toggle');
  const panel = $('#ai-chat-panel');
  const input = $('#ai-input');
  const form = $('#ai-form');
  if (panel.hidden) toggle.click();
  input.value = `Explain this story in detail and why it matters: "${story.title}" (${story.source_name}) — ${story.summary}`;
  form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
};

$('#source-filter')?.addEventListener('change', (e) => {
  state.source = e.target.value;
  render();
});

$('#keywords-btn')?.addEventListener('click', () => {
  const input = prompt('Highlight keywords (comma-separated, e.g. NVIDIA, SpaceX, Rust):', state.keywords.join(', '));
  if (input === null) return;
  state.keywords = input.split(',').map((k) => k.trim()).filter(Boolean);
  try { localStorage.setItem('highlight_keywords', JSON.stringify(state.keywords)); } catch {}
  render();
});

$('#export-btn')?.addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  const list = getFilteredStories();
  const md = list.map((s) => `- **${s.title}** (${s.source_name}) — ${s.summary} [Link](${s.source_url})`).join('\n');
  try {
    await navigator.clipboard.writeText(md || 'No stories to export.');
    btn.textContent = '✓ Exported';
    setTimeout(() => { btn.textContent = '📋 Export'; }, 1400);
  } catch {}
});

$('#listen-btn')?.addEventListener('click', (e) => {
  const btn = e.currentTarget;
  if (!('speechSynthesis' in window)) return;
  if (speechSynthesis.speaking) {
    speechSynthesis.cancel();
    btn.textContent = '🔊';
    return;
  }
  const tldr = $('#tldr-content')?.textContent || '';
  const useTldr = tldr && !tldr.startsWith('Click Generate') && !tldr.startsWith('Generating');
  const text = useTldr
    ? tldr
    : getFilteredStories().slice(0, 10).map((s, i) => `${i + 1}. ${s.title}. ${s.summary}`).join(' ');
  if (!text) return;
  const utter = new SpeechSynthesisUtterance(text);
  utter.onend = () => { btn.textContent = '🔊'; };
  utter.onerror = () => { btn.textContent = '🔊'; };
  btn.textContent = '⏹';
  speechSynthesis.speak(utter);
});
