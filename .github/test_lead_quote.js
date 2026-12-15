/* Run from the repository root: node .github/test_lead_quote.js.
 * Exercises the real quick-form handler in an isolated VM; no network or contacts.
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'assets', 'lead-quote.js'), 'utf8');

function mount(options = {}) {
  let submitHandler;
  let now = 0;
  let timerId = 0;
  let reports = 0;
  let prevented = 0;
  let navigationAttempts = 0;
  let throwsRemaining = 0;
  const timers = new Map();
  const events = [];
  const navigation = [];
  const windowListeners = {};
  const documentListeners = {};
  function listen(listeners, type, handler) {
    (listeners[type] ??= []).push(handler);
  }
  function emit(listeners, type, event = {}) {
    for (const handler of listeners[type] || []) handler(event);
  }
  const form = {
    elements: {
      service: { value: options.service ?? 'Kamera ve Alarm' },
      region: { value: options.region ?? 'Foça' },
      details: { value: options.details ?? 'Bahçe girişi için teklif' }
    },
    checkValidity() { return options.valid !== false; },
    reportValidity() { reports += 1; },
    getAttribute(name) { return name === 'data-lead-source' ? 'Foça kamera' : null; },
    addEventListener(type, handler) {
      assert.equal(type, 'submit');
      submitHandler = handler;
    }
  };
  const window = {
    location: { assign(url) {
      navigationAttempts += 1;
      if (throwsRemaining > 0) { throwsRemaining -= 1; throw new Error('Navigation blocked'); }
      navigation.push({ url, at: now });
    } },
    setTimeout(callback, delay) {
      timerId += 1;
      timers.set(timerId, { callback, at: now + delay });
      return timerId;
    },
    clearTimeout(id) { timers.delete(id); },
    addEventListener(type, handler) { listen(windowListeners, type, handler); }
  };
  if (options.tracking !== 'missing') {
    window.ozayTrack = function (name, payload, callback) {
      events.push({ name, payload, callback });
      return typeof options.track === 'function' ? options.track(name, payload, callback) : true;
    };
  }
  const document = {
    visibilityState: 'visible',
    addEventListener(type, handler) { listen(documentListeners, type, handler); },
    querySelectorAll(selector) {
      assert.equal(selector, 'form.oz-lead__form');
      return [form];
    }
  };
  vm.runInNewContext(source, { window, document });
  return {
    events,
    navigation,
    timers,
    submit() { submitHandler.call(form, { preventDefault() { prevented += 1; } }); },
    pageshow(persisted = false) { emit(windowListeners, 'pageshow', { persisted }); },
    visibility(state) { document.visibilityState = state; emit(documentListeners, 'visibilitychange'); },
    focus() { emit(windowListeners, 'focus'); },
    throwNextNavigation() { throwsRemaining += 1; },
    advance(ms) {
      const end = now + ms;
      while (true) {
        const next = [...timers.entries()].filter(([, timer]) => timer.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        timers.delete(next[0]);
        now = next[1].at;
        next[1].callback();
      }
      now = end;
    },
    get reports() { return reports; },
    get prevented() { return prevented; },
    get navigationAttempts() { return navigationAttempts; }
  };
}

const tests = [];
function test(name, run) {
  run();
  tests.push(name);
  console.log('PASS ' + name);
}

test('Loading the handler does not track or navigate', () => {
  const page = mount();
  assert.equal(page.events.length, 0);
  assert.equal(page.navigation.length, 0);
});

test('Invalid input reports validity without tracking or navigation', () => {
  const page = mount({ valid: false });
  page.submit();
  assert.equal(page.reports, 1);
  assert.equal(page.prevented, 1);
  assert.equal(page.events.length, 0);
  assert.equal(page.navigation.length, 0);
});

test('Blank required text cannot be submitted', () => {
  const page = mount({ service: '   ' });
  page.submit();
  assert.equal(page.reports, 1);
  assert.equal(page.events.length, 0);
  assert.equal(page.navigation.length, 0);
});

test('Missing tracking opens WhatsApp immediately', () => {
  const page = mount({ tracking: 'missing' });
  page.submit();
  assert.equal(page.navigation.length, 1);
  assert.equal(page.navigation[0].at, 0);
  assert.equal(page.timers.size, 0);
});

test('Tracking declined opens immediately and cancels its timer', () => {
  const page = mount({ track: () => false });
  page.submit();
  page.advance(1000);
  assert.equal(page.events.length, 1);
  assert.equal(page.navigation.length, 1);
  assert.equal(page.navigation[0].at, 0);
  assert.equal(page.timers.size, 0);
});

test('Tracking exception cannot trap a valid quote', () => {
  const page = mount({ track: () => { throw new Error('Blocked tracker'); } });
  page.submit();
  page.advance(1000);
  assert.equal(page.navigation.length, 1);
  assert.equal(page.navigation[0].at, 0);
  assert.equal(page.timers.size, 0);
});

test('Accepted tracking waits for callback before navigating once', () => {
  const page = mount();
  page.submit();
  assert.equal(page.events.length, 1);
  assert.equal(page.navigation.length, 0);
  page.advance(100);
  page.events[0].callback();
  page.events[0].callback();
  page.advance(1000);
  assert.equal(page.navigation.length, 1);
  assert.equal(page.navigation[0].at, 100);
  assert.equal(page.timers.size, 0);
});

test('Repeated submits while tracking is pending produce one event and navigation', () => {
  const page = mount();
  page.submit();
  page.submit();
  page.submit();
  assert.equal(page.events.length, 1);
  assert.equal(page.timers.size, 1);
  assert.equal(page.navigation.length, 0);
  page.events[0].callback();
  page.advance(1000);
  assert.equal(page.navigation.length, 1);
});

test('Returning after callback navigation allows a new submission', () => {
  const page = mount();
  page.submit();
  page.events[0].callback();
  assert.equal(page.navigation.length, 1);
  page.pageshow(true);
  page.submit();
  assert.equal(page.events.length, 2);
  assert.equal(page.navigation.length, 1);
  page.events[1].callback();
  page.advance(1000);
  assert.equal(page.navigation.length, 2);
});

test('Returning after fallback navigation allows a new submission', () => {
  const page = mount();
  page.submit();
  page.advance(700);
  assert.equal(page.navigation.length, 1);
  page.pageshow(true);
  page.submit();
  assert.equal(page.events.length, 2);
  page.advance(700);
  assert.equal(page.navigation.length, 2);
});

test('Callback keeps the lock until a real page or app return', () => {
  const page = mount();
  page.submit();
  page.events[0].callback();
  page.submit();
  page.advance(1000);
  assert.equal(page.events.length, 1);
  assert.equal(page.navigation.length, 1);
});

test('Initial pageshow and focus never unlock a pending or started handoff', () => {
  const page = mount();
  page.submit();
  page.pageshow(false);
  page.focus();
  page.submit();
  assert.equal(page.events.length, 1);
  page.events[0].callback();
  page.pageshow(false);
  page.focus();
  page.submit();
  assert.equal(page.events.length, 1);
  assert.equal(page.navigation.length, 1);
});

test('Native app hidden-to-visible return permits one new submission', () => {
  const page = mount();
  page.submit();
  page.events[0].callback();
  page.visibility('visible');
  page.submit();
  assert.equal(page.events.length, 1);
  page.visibility('hidden');
  page.visibility('visible');
  page.submit();
  assert.equal(page.events.length, 2);
  page.events[0].callback();
  assert.equal(page.navigation.length, 1);
  page.events[1].callback();
  assert.equal(page.navigation.length, 2);
});

test('Visibility changes before navigation do not count as an app return', () => {
  const page = mount();
  page.submit();
  page.visibility('hidden');
  page.visibility('visible');
  page.submit();
  assert.equal(page.events.length, 1);
  page.events[0].callback();
  page.visibility('visible');
  page.submit();
  assert.equal(page.events.length, 1);
  assert.equal(page.navigation.length, 1);
});

test('Navigation exception permits retry and invalidates old callbacks', () => {
  const page = mount();
  page.throwNextNavigation();
  page.submit();
  page.events[0].callback();
  assert.equal(page.navigationAttempts, 1);
  assert.equal(page.navigation.length, 0);
  page.events[0].callback();
  page.advance(1000);
  assert.equal(page.navigationAttempts, 1);
  page.submit();
  page.events[1].callback();
  assert.equal(page.events.length, 2);
  assert.equal(page.navigationAttempts, 2);
  assert.equal(page.navigation.length, 1);
});

test('BFCache return cancels a request that had not navigated yet', () => {
  const page = mount();
  page.submit();
  page.pageshow(true);
  page.events[0].callback();
  page.advance(1000);
  assert.equal(page.navigation.length, 0);
  assert.equal(page.timers.size, 0);
  page.submit();
  page.events[1].callback();
  assert.equal(page.navigation.length, 1);
});

test('No callback still opens within 700 ms', () => {
  const page = mount();
  page.submit();
  page.advance(699);
  assert.equal(page.navigation.length, 0);
  page.advance(1);
  assert.equal(page.navigation.length, 1);
  assert.equal(page.navigation[0].at, 700);
});

test('Late callback after fallback cannot navigate twice', () => {
  const page = mount();
  page.submit();
  page.advance(700);
  page.events[0].callback();
  page.advance(1000);
  assert.equal(page.navigation.length, 1);
});

test('Synchronous repeated callbacks navigate once', () => {
  const page = mount({ track: (name, payload, callback) => { callback(); callback(); return true; } });
  page.submit();
  page.advance(1000);
  assert.equal(page.events.length, 1);
  assert.equal(page.navigation.length, 1);
  assert.equal(page.timers.size, 0);
});

test('Event payload excludes region, source and free text; WhatsApp keeps the message', () => {
  const page = mount({ region: 'Özel proje konumu', details: 'X'.repeat(700), track: () => false });
  page.submit();
  assert.equal(page.events[0].name, 'whatsapp_quote_opened');
  assert.deepEqual(JSON.parse(JSON.stringify(page.events[0].payload)), {
    service: 'Kamera ve Alarm', form_type: 'quick'
  });
  const target = new URL(page.navigation[0].url);
  assert.equal(target.origin + target.pathname, 'https://wa.me/905384843479');
  const message = target.searchParams.get('text');
  assert.ok(message.includes('Bölge: Özel proje konumu'));
  assert.ok(message.includes('İlgilendiğim sayfa: Foça kamera'));
  assert.ok(message.includes('İhtiyacım: ' + 'X'.repeat(600)));
  assert.ok(!message.includes('X'.repeat(601)));
});

console.log(`${tests.length}/${tests.length} quick-quote tests passed.`);
