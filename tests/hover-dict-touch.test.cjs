const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const jsdomPath = process.env.TEST_JSDOM_PATH ||
  path.join(os.tmpdir(), 'elien-focus-tests', 'node_modules', 'jsdom');
const { JSDOM } = require(jsdomPath);
const source = fs.readFileSync(
  path.join(__dirname, '..', 'fenbi', 'modules', 'hover-dict.js'),
  'utf8'
);

function pointerEvent(window, type, pointerType) {
  const event = new window.MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    buttons: type === 'pointerup' ? 0 : 1,
  });
  Object.defineProperty(event, 'pointerType', { value: pointerType });
  return event;
}

function setup(options = {}) {
  const dom = new JSDOM(
    '<!doctype html><html><body><main id="article"><p id="text">测试划词内容和第二段文字以及更多超过二十四个字的补充内容继续延伸</p><p id="other">另一个词语</p></main></body></html>',
    { url: 'https://spa.fenbi.com/ti/exam/solution/test', pretendToBeVisual: true, runScripts: 'outside-only' }
  );
  const { window } = dom;
  const { document } = window;
  const requests = [];
  let coarse = !!options.coarse;
  window.GM_getValue = (key, fallback) => fallback;
  window.GM_setValue = () => {};
  window.GM_xmlhttpRequest = (details) => {
    requests.push(details.url);
    if (typeof details.onerror === 'function') details.onerror();
  };
  window.matchMedia = () => ({ matches: coarse, media: '(pointer: coarse)', addEventListener() {}, removeEventListener() {} });
  window.Range.prototype.getClientRects = () => [{
    top: 100, bottom: 120, left: 100, right: 180, width: 80, height: 20,
  }];
  window.Range.prototype.getBoundingClientRect = () => ({
    top: 100, bottom: 120, left: 100, right: 180, width: 80, height: 20,
  });

  window.eval(source);
  const api = window.__FoxBiliAssistantModules.hoverDict;
  api.configure('.ed-tip{pointer-events:auto}');
  api.enable();
  const articleText = document.getElementById('text').firstChild;
  const otherText = document.getElementById('other').firstChild;

  function select(start, end, node = articleText) {
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.dispatchEvent(new window.Event('selectionchange'));
  }

  function clearSelection() {
    window.getSelection().removeAllRanges();
    document.dispatchEvent(new window.Event('selectionchange'));
  }

  function pointer(type, pointerType, target = document.getElementById('text')) {
    target.dispatchEvent(pointerEvent(window, type, pointerType));
  }

  function gesture(pointerType, start, end, node = articleText) {
    pointer('pointerdown', pointerType, node.parentElement);
    select(start, end, node);
    pointer('pointerup', pointerType, node.parentElement);
    document.dispatchEvent(new window.MouseEvent('mouseup', { bubbles: true, button: 0 }));
  }

  function host() {
    return document.getElementById('foxbili-dict-host');
  }

  function chip() {
    return host() && host().shadowRoot.querySelector('.ed-lookup-chip');
  }

  function tip() {
    return host() && host().shadowRoot.querySelector('.ed-tip');
  }

  return {
    dom, window, document, api, requests, host, chip, tip, select, clearSelection,
    pointer, gesture, articleText, otherText,
    setCoarse(value) { coarse = !!value; },
  };
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test('mouse selection keeps automatic lookup after the short debounce', async () => {
  const env = setup();
  try {
    env.gesture('mouse', 0, 2);
    await wait(80);
    assert.equal(env.requests.length, 0, 'mouse lookup should still be debounced');
    await wait(260);
    assert.ok(env.requests.length > 0, 'mouse selection should query automatically');
    assert.equal(env.tip().hidden, false, 'mouse selection should show the card');
  } finally {
    env.dom.window.close();
  }
});

test('touch selection waits for a stable selection and shows only a lookup chip', async () => {
  const env = setup();
  try {
    env.pointer('pointerdown', 'touch', env.document.getElementById('text'));
    env.select(0, 2);
    await wait(300);
    env.select(0, 4);
    await wait(300);
    assert.equal(env.requests.length, 0, 'mid-selection pauses must not request a definition');
    assert.equal(env.chip(), null, 'the old build has no lookup chip');
    env.pointer('pointerup', 'touch', env.document.getElementById('text'));
    await wait(560);
    assert.ok(env.chip(), 'a stable touch selection should reveal a lookup chip');
    assert.equal(env.chip().hidden, false);
    assert.equal(env.requests.length, 0, 'showing the chip must not query yet');
    assert.equal(env.tip() && env.tip().hidden, true, 'the dictionary card must stay hidden');
  } finally {
    env.dom.window.close();
  }
});

test('tapping the chip queries the current word and opens the card', async () => {
  const env = setup();
  try {
    env.gesture('touch', 0, 2);
    await wait(560);
    const button = env.chip();
    assert.ok(button, 'chip should exist before tapping');
    button.dispatchEvent(new env.window.MouseEvent('click', { bubbles: true, cancelable: true }));
    await wait(50);
    assert.equal(env.requests.length, 3, 'dictionary and usage requests should start');
    assert.equal(env.tip().hidden, false, 'tapping should open the dictionary card');
    assert.equal(button.hidden, true, 'chip should hide after opening the card');
  } finally {
    env.dom.window.close();
  }
});

test('adjusting a touch selection hides the stale chip and repositions after settling', async () => {
  const env = setup();
  try {
    env.gesture('touch', 0, 2);
    await wait(560);
    assert.ok(env.chip() && !env.chip().hidden);
    env.select(0, 4);
    assert.equal(env.chip().hidden, true, 'chip must hide immediately when selection changes');
    await wait(560);
    assert.equal(env.chip().hidden, false, 'a new stable selection should show the chip again');
    assert.equal(env.tip().hidden, true, 'the dictionary card must remain hidden');
    env.clearSelection();
    assert.equal(env.chip().hidden, true, 'a collapsed selection must hide the chip');
  } finally {
    env.dom.window.close();
  }
});

test('coarse pointers default to touch gating and mouse restores auto lookup', async () => {
  const env = setup({ coarse: true });
  try {
    env.select(0, 2);
    await wait(300);
    assert.equal(env.requests.length, 0, 'coarse pointer should not auto-query');
    await wait(260);
    assert.ok(env.chip() && !env.chip().hidden, 'coarse pointer should reveal the chip');
    env.gesture('mouse', 0, 2);
    await wait(280);
    assert.ok(env.requests.length > 0, 'switching to mouse should restore automatic lookup');
  } finally {
    env.dom.window.close();
  }
});

test('outside taps, oversize selections and disabling leave no chip or request', async () => {
  const env = setup();
  try {
    env.gesture('touch', 0, 2);
    await wait(560);
    env.pointer('pointerdown', 'touch', env.document.getElementById('other'));
    assert.equal(env.chip().hidden, true, 'outside tap hides the chip');

    env.gesture('touch', 0, 28);
    await wait(560);
    assert.equal(env.chip().hidden, true, 'oversize selection must not show a chip');

    env.gesture('touch', 0, 2);
    await wait(560);
    assert.equal(env.chip().hidden, false);
    env.api.disable();
    assert.equal(env.chip().hidden, true, 'disabling hides the chip');
    assert.equal(env.requests.length, 0, 'no test path should query the online dictionary');
  } finally {
    env.dom.window.close();
  }
});

test('Escape dismisses the touch chip and keeps it dismissed after keyup', async () => {
  const env = setup();
  try {
    env.gesture('touch', 0, 2);
    await wait(560);
    assert.equal(env.chip().hidden, false);
    const escape = { key: 'Escape', bubbles: true, cancelable: true };
    env.document.dispatchEvent(new env.window.KeyboardEvent('keydown', escape));
    env.document.dispatchEvent(new env.window.KeyboardEvent('keyup', escape));
    assert.equal(env.chip().hidden, true, 'Escape hides the chip');
    await wait(600);
    assert.equal(env.chip().hidden, true, 'keyup must not bring the dismissed chip back');
    assert.equal(env.requests.length, 0, 'dismissing the chip must not query');
  } finally {
    env.dom.window.close();
  }
});
