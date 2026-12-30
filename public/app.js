import { fireworks, fireworkImage } from './fireworks.js';
import { playFirework } from './animation.js';
import { openStoryStudio } from './story.js';
import { openWrappedStudio } from './wrapped-video.js';

const $ = id => document.getElementById(id);
const views = [...document.querySelectorAll('.view')];
const effects = new Map(fireworks.map(effect => [effect.id, effect]));
const defaultEffect = 'blue-tide';
const ownership = new Map();
const prompts = [
  'What’s one memory of us you’ll keep?',
  'What’s something you’d like to thank me for this year?',
  'What’s one thing you wish for me in the new year?'
];
const idPattern = /^[\w-]{12}$/;
const tokenPattern = /^[\w-]{43}$/;

let currentView = 'home';
let routeVersion = 0;
let countdownTimer;
let previousInbox = readLocal('pop-my-year:last');
let currentInvitation;
let currentInbox;
let draft;
let sealedSubmission;
let promptIndex = 0;
const activeAnimations = new WeakMap();
let opening = false;
let displayedLetterId;

function readLocal(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function saveOwner(id, token) {
  ownership.set(id, token);
  previousInbox = id;
  try {
    localStorage.setItem(`pop-my-year:owner:${id}`, token);
    localStorage.setItem('pop-my-year:last', id);
  } catch { /* The private backup link still works when browser storage is blocked. */ }
}

function ownerToken(id) {
  const saved = ownership.get(id) ?? readLocal(`pop-my-year:owner:${id}`);
  return tokenPattern.test(saved ?? '') ? saved : null;
}

function pageUrl(params = {}, secret) {
  const url = new URL(location.pathname, location.origin);
  url.search = new URLSearchParams(params);
  if (secret) url.hash = new URLSearchParams({ key: secret });
  return url;
}

function go(params, replace = false) {
  const url = pageUrl(params);
  if (url.href !== location.href) history[replace ? 'replaceState' : 'pushState'](null, '', url);
  void renderRoute();
}

async function api(id = '', action = '', { body, token, method = body ? 'POST' : 'GET' } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`/api/inboxes${id ? `/${id}` : ''}${action ? `/${action}` : ''}`, {
    method, headers, body: body ? JSON.stringify(body) : undefined
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? 'The request could not be completed.');
  return result;
}

function textStatus(id, message) {
  const element = $(id);
  element.textContent = message;
  element.hidden = !message;
}

function setNav(element, kind, label, href) {
  element.dataset.nav = kind;
  element.textContent = label;
  element.href = href;
}

function show(view, focus = true) {
  const changed = currentView !== view;
  currentView = view;
  document.body.dataset.view = view;
  views.forEach(element => { element.hidden = element.id !== view; });
  const header = $('header-link');
  if (view === 'write' || view === 'choose') {
    setNav(header, 'back', 'Back', view === 'choose' ? pageUrl({ to: currentInvitation.id }) : pageUrl());
    const icon = new Image(16, 16);
    icon.src = './assets/back.svg';
    icon.alt = '';
    header.prepend(icon);
  } else if (['share', 'locked', 'reveal'].includes(view)) {
    setNav(header, 'share', 'My link', pageUrl({ view: 'share', inbox: currentInbox?.id ?? previousInbox }));
  } else {
    setNav(header, 'inbox', 'My Letters', pageUrl({ view: 'inbox', ...(previousInbox ? { inbox: previousInbox } : {}) }));
  }
  const title = $(view)?.querySelector('h1');
  document.title = view === 'home' || !title ? 'Pop My Year' : `${title.textContent.trim().replace(/\s+/g, ' ')} · Pop My Year`;
  if (changed && focus) {
    window.scrollTo(0, 0);
    title?.focus({ preventScroll: true });
  }
}

function showMessage(title, copy, { detail = '', next = 'home', label = 'Done' } = {}) {
  $('message-title').textContent = title;
  $('message-copy').textContent = copy;
  textStatus('message-detail', detail);
  const url = next === 'share' && previousInbox ? pageUrl({ view: 'share', inbox: previousInbox }) : pageUrl();
  setNav($('message-action'), next, label, url);
  show('message');
}

function countLetter(value) {
  $('letter-count').textContent = `${value.length.toLocaleString('en-US')} / 2,000`;
}

function configureDraft(recipient) {
  if (draft?.recipientId === recipient.id) return;
  draft = {
    recipientId: recipient.id, message: '', signature: 'anonymous', sender: '', firework: defaultEffect,
    receipt: [...crypto.getRandomValues(new Uint8Array(18))].map(value => value.toString(16).padStart(2, '0')).join('')
  };
  $('write-form').reset();
  $('effect-form').reset();
  countLetter('');
}

function showWriter() {
  $('recipient-name').textContent = `To ${currentInvitation.name}`;
  $('letter-message').value = draft.message;
  $('write-form').elements.signature.value = draft.signature;
  countLetter(draft.message);
  textStatus('write-error', '');
  show('write');
}

function setEffect(id) {
  const effect = effects.get(id);
  if (!effect) return;
  draft.firework = id;
  $('effect-form').elements.firework.value = id;
  $('preview-image').src = fireworkImage(effect);
  $('preview-image').alt = `${effect.name} firework`;
}

function showPicker() {
  const named = draft.signature === 'named';
  $('effect-description').textContent = `Your choice plays when ${currentInvitation.name} opens your letter at midnight.`;
  $('sender-field').hidden = !named;
  $('sender-name').disabled = !named;
  $('sender-name').required = named;
  $('sender-name').value = draft.sender;
  $('anonymous-note').hidden = named;
  textStatus('send-error', '');
  setEffect(draft.firework);
  show('choose');
}

function showShare(inbox) {
  currentInbox = inbox;
  $('invitation-name').textContent = `Letters for ${inbox.name}`;
  $('public-link').value = pageUrl({ to: inbox.id }).href;
  $('copy-link').textContent = 'Copy link';
  textStatus('share-status', '');
  show('share');
}

function showLocked(inbox, version) {
  currentInbox = inbox;
  const start = performance.now();
  const pad = number => String(number).padStart(2, '0');
  $('sealed-count').textContent = pad(inbox.count);
  $('sealed-label').textContent = inbox.count === 1 ? 'sealed letter, waiting for you' : 'sealed letters, waiting for you';
  $('unlock-zone').textContent = `00:00 · ${inbox.timeZone.replaceAll('_', ' ')}`;
  show('locked');

  function update() {
    if (version !== routeVersion) return;
    const remaining = Math.max(0, inbox.opensAt - inbox.serverNow - (performance.now() - start));
    const minutes = Math.ceil(remaining / 60000);
    $('days').textContent = pad(Math.floor(minutes / 1440));
    $('hours').textContent = pad(Math.floor((minutes % 1440) / 60));
    $('minutes').textContent = pad(minutes % 60);
    if (!remaining || performance.now() - start >= 15000) void renderRoute({ quietly: true });
    else countdownTimer = setTimeout(update, Math.min(1000, remaining));
  }
  update();
}

function letterCard(letter) {
  const card = document.createElement('article');
  card.className = 'letter-card';
  card.tabIndex = -1;
  const sender = document.createElement('strong');
  sender.textContent = letter.sender ? `From ${letter.sender}` : 'Anonymous letter';
  const effect = document.createElement('p');
  effect.className = 'note letter-effect';
  effect.textContent = effects.get(letter.firework).name;
  const body = document.createElement('p');
  body.className = 'letter-body';
  body.textContent = letter.message;
  card.append(sender, body, effect);
  return card;
}

function showLetterOnStage(letter, popping = false) {
  const paper = $('reveal-paper');
  displayedLetterId = letter?.id;
  paper.hidden = !letter;
  if (!letter) {
    paper.replaceChildren();
    return;
  }
  const card = letterCard(letter);
  if (popping) card.classList.add('letter-popping');
  paper.replaceChildren(card);
}

function letterButton(letter, index) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'letter-button';
  button.dataset.letter = letter.id;
  button.disabled = opening;
  button.setAttribute('aria-controls', 'reveal-paper');
  const title = document.createElement('strong');
  const action = document.createElement('span');
  if (letter.opened) {
    title.textContent = letter.sender ? `Letter from ${letter.sender}` : 'Anonymous letter';
    action.textContent = 'Read again';
    button.setAttribute('aria-pressed', String(letter.id === displayedLetterId));
  } else {
    title.textContent = `Sealed letter ${index + 1}`;
    action.textContent = 'Pop to open';
  }
  button.append(title, action);
  return button;
}

function renderLetters() {
  const { letters } = currentInbox;
  const unopened = letters.filter(letter => !letter.opened);
  const list = $('letter-list');
  list.replaceChildren(...letters.map(letterButton));
  if (!letters.length) {
    const empty = document.createElement('p');
    empty.className = 'empty-letters';
    empty.textContent = 'No letters yet. Share your invitation to give friends a place to write.';
    list.append(empty);
  }
  const count = letters.length;
  $('reveal-count').textContent = `${count} ${count === 1 ? 'letter' : 'letters'} · ${count} ${count === 1 ? 'pop' : 'pops'}`;
  const button = $('pop-all');
  button.hidden = !unopened.length;
  button.disabled = opening;
  button.textContent = `Pop ${unopened.length} unopened ${unopened.length === 1 ? 'letter' : 'letters'}`;
  $('play-wrapped').hidden = !count || unopened.length > 0 || opening;
}

function showReveal(inbox) {
  currentInbox = inbox;
  $('reveal-name').textContent = `${inbox.name}.`;
  textStatus('reveal-error', '');
  showLetterOnStage(inbox.letters.find(letter => letter.opened));
  renderLetters();
  show('reveal');
}

async function renderRoute({ quietly = false, focus = true } = {}) {
  clearTimeout(countdownTimer);
  const version = ++routeVersion;
  const params = new URLSearchParams(location.search);
  const view = params.get('view');
  const receiverId = params.get('to');
  const id = params.get('inbox') ?? previousInbox;
  const privateKey = new URLSearchParams(location.hash.slice(1)).get('key');
  if (privateKey && idPattern.test(id ?? '') && tokenPattern.test(privateKey)) {
    saveOwner(id, privateKey);
    history.replaceState(null, '', pageUrl({ view: 'inbox', inbox: id }));
  }

  try {
    if (receiverId) {
      if (!idPattern.test(receiverId)) throw new Error('This Pop My Year link could not be found.');
      if (currentInvitation?.id !== receiverId) {
        show('loading', false);
        const info = await api(receiverId);
        if (version !== routeVersion) return;
        currentInvitation = info;
      }
      const step = params.get('step');
      if (step === 'sealed' && sealedSubmission?.recipientId === receiverId) {
        const copy = Date.now() < currentInvitation.opensAt
          ? `${currentInvitation.name} can open your words at midnight with the firework you chose.`
          : `${currentInvitation.name} can now open your words with the firework you chose.`;
        return showMessage('Your letter is sealed.', copy, { detail: sealedSubmission.effect.name });
      }
      configureDraft(currentInvitation);
      if (step === 'firework' && draft.message) return showPicker();
      return showWriter();
    }

    if (view === 'inbox' || view === 'share' || privateKey) {
      const token = ownerToken(id);
      if (!idPattern.test(id ?? '') || !token) {
        return showMessage('My Letters', 'Create an invitation to start collecting letters. If you already have an inbox, open the private inbox link you saved.', { label: 'Create a link' });
      }
      if (!quietly) show('loading', false);
      const inbox = await api(id, 'mine', { token });
      if (version !== routeVersion) return;
      saveOwner(id, token);
      if (view === 'share' && !privateKey) return showShare(inbox);
      return inbox.locked ? showLocked(inbox, version) : showReveal(inbox);
    }

    show('home', focus);
  } catch (error) {
    if (version === routeVersion) showMessage('Couldn’t open this page.', error.message, { label: 'Back to home' });
  }
}

async function copyValue(value, selectableInput) {
  try {
    await navigator.clipboard.writeText(value);
    return;
  } catch {
    const input = selectableInput ?? document.createElement('textarea');
    if (!selectableInput) {
      input.className = 'sr-only';
      input.value = value;
      document.body.append(input);
    }
    input.select();
    const copied = document.execCommand('copy');
    if (!selectableInput) input.remove();
    if (!copied) throw new Error('Clipboard access was blocked by your browser.');
  }
}

function buildPicker() {
  const options = fireworks.map(effect => {
    const label = document.createElement('label');
    label.className = 'choice effect-choice';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'firework';
    radio.value = effect.id;
    radio.defaultChecked = effect.id === defaultEffect;
    const content = document.createElement('span');
    const picture = new Image(56, 56);
    picture.src = fireworkImage(effect);
    picture.alt = '';
    content.append(picture, effect.name);
    label.append(radio, content);
    const preview = () => {
      if (currentView !== 'choose') return;
      void animate(content, effect);
      void animate($('preview-stage'), effect);
    };
    label.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') preview(); });
    radio.addEventListener('focus', preview);
    radio.addEventListener('change', preview);
    label.addEventListener('click', () => { if (radio.checked) preview(); });
    return label;
  });
  $('effect-choices').append(...options);
}

async function animate(stage, effect, options = {}) {
  activeAnimations.get(stage)?.abort();
  const controller = new AbortController();
  activeAnimations.set(stage, controller);
  stage.classList.add('is-playing');
  try { await playFirework(stage, effect, { ...options, signal: controller.signal }); }
  finally {
    if (activeAnimations.get(stage) === controller) {
      stage.classList.remove('is-playing');
      activeAnimations.delete(stage);
    }
  }
}

function playLetterFirework(stage, firework) {
  const effect = effects.get(firework);
  return animate(stage, effect, { originY: 0.5, artwork: fireworkImage(effect) });
}

async function openLetters(ids, trigger) {
  if (opening || !currentInbox || !ids.length) return;
  const version = routeVersion;
  const inbox = currentInbox;
  const stage = $('reveal-stage');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  opening = true;
  textStatus('reveal-error', '');
  renderLetters();
  let lastOpened = false;
  try {
    for (const [index, id] of ids.entries()) {
      if (version !== routeVersion) break;
      const opened = await api(inbox.id, `letters/${id}/open`, { token: ownerToken(inbox.id), method: 'POST' });
      if (version !== routeVersion) break;
      showLetterOnStage();
      const { top, bottom } = stage.getBoundingClientRect();
      if (top < 0 || bottom > innerHeight) {
        stage.scrollIntoView({ block: 'center', behavior: reduced ? 'instant' : 'smooth' });
      }
      await playLetterFirework(stage, opened.firework);
      if (version !== routeVersion) break;
      inbox.letters.splice(inbox.letters.findIndex(letter => letter.id === id), 1, opened);
      showLetterOnStage(opened, true);
      lastOpened = true;
      $('reveal-status').textContent = `${opened.sender ? `Letter from ${opened.sender}` : 'Anonymous letter'} opened.`;
      renderLetters();
      if (index < ids.length - 1) await new Promise(resolve => setTimeout(resolve, reduced ? 450 : 1300));
    }
  } catch (error) {
    if (version === routeVersion) textStatus('reveal-error', error.message);
  } finally {
    opening = false;
    if (currentView === 'reveal') renderLetters();
    if (version === routeVersion) {
      if (lastOpened) $('reveal-paper').firstElementChild?.focus();
      else if (trigger?.isConnected) trigger.focus();
      else $('letter-list').querySelector(`[data-letter="${ids[0]}"]`)?.focus();
    }
  }
}

buildPicker();

document.addEventListener('click', event => {
  const link = event.target.closest('a[data-nav]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const kind = link.dataset.nav;
  if (kind === 'home') go({});
  if (kind === 'back') go(currentView === 'choose' ? { to: currentInvitation.id } : {});
  if (kind === 'inbox' || kind === 'share') go({ view: kind, ...(previousInbox ? { inbox: previousInbox } : {}) });
});

window.addEventListener('popstate', () => void renderRoute());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentView === 'locked') void renderRoute({ quietly: true });
});

$('create-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  textStatus('create-error', '');
  const version = routeVersion;
  try {
    const created = await api('', '', { body: { name: $('creator-name').value, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } });
    saveOwner(created.id, created.ownerToken);
    if (version === routeVersion) go({ view: 'share', inbox: created.id });
  } catch (error) { textStatus('create-error', error.message); }
  finally { button.disabled = false; }
});

$('copy-link').addEventListener('click', async () => {
  try {
    await copyValue($('public-link').value, $('public-link'));
    $('copy-link').textContent = '✓ Link copied';
    textStatus('share-status', 'Invitation link copied.');
  } catch (error) {
    $('public-link').select();
    textStatus('share-status', `${error.message} You can copy the selected link manually.`);
  }
});

$('copy-recovery').addEventListener('click', async () => {
  const inbox = currentInbox;
  try {
    await copyValue(pageUrl({ view: 'inbox', inbox: inbox.id }, ownerToken(inbox.id)).href);
    textStatus('share-status', 'Private inbox link copied.');
  } catch (error) { textStatus('share-status', error.message); }
});

$('story-save').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await openStoryStudio(currentInbox);
  } catch (error) { textStatus('share-status', error.message); }
  finally { button.disabled = false; }
});

$('next-guide').addEventListener('click', () => {
  promptIndex = (promptIndex + 1) % prompts.length;
  $('guide-question').textContent = prompts[promptIndex];
});

$('letter-message').addEventListener('input', event => {
  draft.message = event.target.value;
  countLetter(draft.message);
  textStatus('write-error', '');
});

$('write-form').addEventListener('change', event => {
  if (event.target.name === 'signature') draft.signature = event.target.value;
});

$('write-form').addEventListener('submit', event => {
  event.preventDefault();
  if (!draft.message.trim()) {
    textStatus('write-error', 'Write a few words before choosing your firework.');
    return $('letter-message').focus();
  }
  go({ to: draft.recipientId, step: 'firework' });
});

$('sender-name').addEventListener('input', event => { draft.sender = event.target.value; });
$('effect-form').addEventListener('change', event => {
  if (event.target.name === 'firework') setEffect(event.target.value);
});

$('play-preview').addEventListener('click', () => {
  if (draft) void animate($('preview-stage'), effects.get(draft.firework));
});
$('preview-stage').addEventListener('pointerenter', event => {
  if (event.pointerType === 'mouse' && draft) void animate($('preview-stage'), effects.get(draft.firework));
});

$('effect-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  textStatus('send-error', '');
  const version = routeVersion;
  const outgoing = draft;
  try {
    await api(outgoing.recipientId, 'letters', {
      body: { message: outgoing.message, sender: outgoing.signature === 'named' ? outgoing.sender : null, firework: outgoing.firework, receipt: outgoing.receipt }
    });
    if (version === routeVersion) {
      sealedSubmission = { recipientId: outgoing.recipientId, effect: effects.get(outgoing.firework) };
      draft = null;
      const target = { to: outgoing.recipientId, step: 'sealed' };
      go(target, true);
    }
  } catch (error) { textStatus('send-error', error.message); }
  finally { button.disabled = false; }
});

$('letter-list').addEventListener('click', event => {
  const button = event.target.closest('[data-letter]');
  if (!button || opening) return;
  const letter = currentInbox.letters.find(item => item.id === button.dataset.letter);
  if (letter.opened) {
    showLetterOnStage(letter);
    renderLetters();
    $('reveal-paper').firstElementChild.focus();
  } else {
    void openLetters([letter.id], button);
  }
});

$('pop-all').addEventListener('click', event => {
  void openLetters(currentInbox.letters.filter(letter => !letter.opened).map(letter => letter.id), event.currentTarget);
});

$('play-wrapped').addEventListener('click', () => {
  if ($('letter-wrapped').open || opening || !currentInbox?.letters.length || currentInbox.letters.some(letter => !letter.opened)) return;
  const fireworkIds = currentInbox.letters.map(letter => letter.firework);
  openWrappedStudio({ name: currentInbox.name, fireworkIds }, fireworkImage);
});

void renderRoute({ focus: false });
