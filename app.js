const CATEGORIES = [
  'Artificial Intelligence',
  'Space Research',
  'Neurotechnology & Biotechnology',
  'Programming & Developer Tools',
  'Trading, Fintech & Markets',
  'Semiconductors, Hardware & Quantum',
  'Regulation, Policy & Big Tech',
  'Climate, Energy & Sustainability',
  'Cybersecurity & Privacy',
  'Consumer Tech & Gadgets',
  'Science & Research',
  'Global Affairs & Geopolitics',
];

// Grouped options for the category menu
const FILTER_SECTIONS = [
  {
    label: 'Browse',
    items: ['All', 'Saved'],
  },
  {
    label: 'Tech & Computing',
    items: [
      'Artificial Intelligence',
      'Programming & Developer Tools',
      'Semiconductors, Hardware & Quantum',
      'Cybersecurity & Privacy',
      'Consumer Tech & Gadgets',
    ],
  },
  {
    label: 'Science & Frontier',
    items: [
      'Space Research',
      'Neurotechnology & Biotechnology',
      'Science & Research',
      'Climate, Energy & Sustainability',
    ],
  },
  {
    label: 'Markets & World',
    items: [
      'Trading, Fintech & Markets',
      'Regulation, Policy & Big Tech',
      'Global Affairs & Geopolitics',
    ],
  },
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
  activeStory: null,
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

  const menu = el('div', { className: 'category-menu' });

  const label = el('label', { className: 'category-menu-label', htmlFor: 'category-select' });
  label.textContent = 'Section';

  const select = el('select', {
    id: 'category-select',
    className: 'category-select',
    'aria-label': 'Filter by section or category',
  });

  for (const section of FILTER_SECTIONS) {
    const group = document.createElement('optgroup');
    group.label = section.label;
    for (const item of section.items) {
      const opt = el('option', { value: item, textContent: item });
      if (item === state.category) opt.selected = true;
      group.append(opt);
    }
    select.append(group);
  }

  select.addEventListener('change', () => {
    state.category = select.value;
    render();
  });

  menu.append(label, select);
  nav.append(menu);
}

function openModal(story) {
  state.activeStory = story;
  const id = story.source_url || story.title;
  const href = safeUrl(story.source_url);

  const modal = $('#story-modal');
  const badge = $('#modal-badge');
  const title = $('#modal-title');
  const summary = $('#modal-summary');
  const source = $('#modal-source');
  const date = $('#modal-date');
  const link = $('#modal-link');
  const saveBtn = $('#modal-save');

  badge.textContent = story.category;
  badge.style.setProperty('--h', hueFor(story.category));
  title.textContent = story.title;
  summary.textContent = story.summary || 'No summary available.';
  source.textContent = story.source_name || '';
  date.dateTime = story.published_at || '';
  date.textContent = fmtDate(story.published_at);

  if (href) {
    link.href = href;
    link.hidden = false;
  } else {
    link.hidden = true;
  }

  const isSaved = state.saved.has(id);
  saveBtn.textContent = isSaved ? '★ Saved' : '☆ Save';
  saveBtn.setAttribute('aria-pressed', String(isSaved));

  // Mark as read when opened
  state.read.add(id);
  saveSet('read_stories', state.read);

  modal.hidden = false;
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  $('#modal-close')?.focus();
}

function closeModal() {
  const modal = $('#story-modal');
  modal.hidden = true;
  modal.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  state.activeStory = null;
  render(); // refresh read state on cards
}

function card(story) {
  const id = story.source_url || story.title;
  const href = safeUrl(story.source_url);

  const isSaved = state.saved.has(id);
  const saveBtn = el('button', { type: 'button', className: 'card-btn', textContent: isSaved ? '★ Saved' : '☆ Save' });
  saveBtn.setAttribute('aria-pressed', String(isSaved));
  saveBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.saved.has(id)) state.saved.delete(id);
    else state.saved.add(id);
    saveSet('saved_stories', state.saved);
    const nowSaved = state.saved.has(id);
    saveBtn.textContent = nowSaved ? '★ Saved' : '☆ Save';
    saveBtn.setAttribute('aria-pressed', String(nowSaved));
    if (state.category === 'Saved') render();
  });

  const shareBtn = el('button', { type: 'button', className: 'card-btn', textContent: '🔗 Copy' });
  shareBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(href || story.title);
      shareBtn.textContent = '✓ Copied';
      setTimeout(() => { shareBtn.textContent = '🔗 Copy'; }, 1400);
    } catch {}
  });

  const askBtn = el('button', { type: 'button', className: 'card-btn', textContent: '✨ Ask AI' });
  askBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (window.askAboutStory) window.askAboutStory(story);
  });

  const textHay = `${story.title} ${story.summary} ${story.source_name}`.toLowerCase();
  const isHighlighted = state.keywords.some((kw) => kw && textHay.includes(kw.toLowerCase()));
  const article = el('article', {
    className: `card${state.read.has(id) ? ' is-read' : ''}${isHighlighted ? ' is-highlighted' : ''}`,
    tabIndex: 0,
    role: 'button',
  });
  article.style.setProperty('--h', hueFor(story.category));
  article.addEventListener('click', () => openModal(story));
  article.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openModal(story);
    }
  });

  article.append(
    el('span', { className: 'badge', textContent: story.category }),
    el('h2', {}, story.title),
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

  // Keep dropdown in sync if category changed elsewhere
  const select = $('#category-select');
  if (select && select.value !== state.category) {
    select.value = state.category;
  }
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

// Modal wiring
$('#modal-close')?.addEventListener('click', closeModal);
$('#story-modal')?.addEventListener('click', (e) => {
  if (e.target.hasAttribute('data-close-modal')) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#story-modal')?.hidden) closeModal();
});

$('#modal-ask')?.addEventListener('click', () => {
  if (state.activeStory && window.askAboutStory) {
    window.askAboutStory(state.activeStory);
    closeModal();
  }
});

$('#modal-save')?.addEventListener('click', () => {
  const story = state.activeStory;
  if (!story) return;
  const id = story.source_url || story.title;
  if (state.saved.has(id)) state.saved.delete(id);
  else state.saved.add(id);
  saveSet('saved_stories', state.saved);
  const btn = $('#modal-save');
  const nowSaved = state.saved.has(id);
  btn.textContent = nowSaved ? '★ Saved' : '☆ Save';
  btn.setAttribute('aria-pressed', String(nowSaved));
});

async function callAI(prompt) {
  // Always use the server-side key so visitors never need their own API key.
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error || 'AI request failed');
  return data?.reply || 'No response from AI assistant.';
}

function setupChat() {
  const toggle = $('#ai-chat-toggle');
  const panel = $('#ai-chat-panel');
  const closeBtn = $('#ai-chat-close');
  const messages = $('#ai-messages');
  const form = $('#ai-form');
  const input = $('#ai-input');

  const addMsg = (text, role) => {
    const node = el('div', { className: `ai-msg ${role}`, textContent: text });
    messages.append(node);
    messages.scrollTop = messages.scrollHeight;
    return node;
  };

  addMsg("Ask me to explain any story, compare topics, or find related news. Powered by the site's shared AI — no API key needed.", 'bot');

  const setOpen = (open) => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) input.focus();
  };

  toggle.addEventListener('click', () => setOpen(panel.hidden));
  closeBtn.addEventListener('click', () => setOpen(false));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) return;
    input.value = '';
    addMsg(q, 'user');

    const pending = addMsg('Thinking…', 'bot');
    const context = state.stories.slice(0, 40).map((s, i) => `${i + 1}. [${s.category}] ${s.title} (${s.source_name}): ${s.summary}`).join('\n');
    const prompt = `You are a concise tech & frontier news assistant. Use today's stories below as context when relevant, and explain clearly.\n\nStories:\n${context}\n\nUser question: ${q}`;

    try {
      pending.textContent = await callAI(prompt);
    } catch (err) {
      pending.textContent = err.message || 'Failed to reach AI assistant.';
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
  const context = state.stories.slice(0, 40).map((s, i) => `${i + 1}. ${s.title}: ${s.summary}`).join('\n');
  const prompt = `Summarize the 3 most important takeaways from today's global tech, science, and frontier news in 3 concise bullet points:\n\n${context}`;

  try {
    const text = await callAI(prompt);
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
    : getFilteredStories().slice(0, 12).map((s, i) => `${i + 1}. ${s.title}. ${s.summary}`).join(' ');
  if (!text) return;
  const utter = new SpeechSynthesisUtterance(text);
  utter.onend = () => { btn.textContent = '🔊'; };
  utter.onerror = () => { btn.textContent = '🔊'; };
  btn.textContent = '⏹';
  speechSynthesis.speak(utter);
});
