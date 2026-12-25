'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
const source = ['js/shared.js', 'js/game.js']
  .map((file) => fs.readFileSync(path.join(root, file), 'utf8'))
  .join('\n');

let now = 0;
let nextFrame = null;
let drawCalls = 0;
const elements = new Map();
const documentListeners = {};
const windowListeners = {};

function checkNumbers(name, args) {
  args.forEach((arg) => {
    if (typeof arg === 'number' && !Number.isFinite(arg)) {
      throw new Error(`${name} received a non-finite coordinate: ${args.join(', ')}`);
    }
  });
  if (name === 'arc' && args[2] < 0) throw new Error('arc received a negative radius');
  if (name === 'ellipse' && (args[2] < 0 || args[3] < 0)) {
    throw new Error('ellipse received a negative radius');
  }
}

const gradient = { addColorStop() {} };
const contextTarget = {
  createLinearGradient(...args) {
    checkNumbers('createLinearGradient', args);
    return gradient;
  },
};
const ctx = new Proxy(contextTarget, {
  get(target, prop) {
    if (prop in target) return target[prop];
    return (...args) => {
      checkNumbers(prop, args);
      drawCalls++;
    };
  },
  set(target, prop, value) {
    target[prop] = value;
    return true;
  },
});

function makeElement(id) {
  const handlers = {};
  return {
    id,
    style: {},
    children: [],
    textContent: '',
    innerHTML: '',
    className: '',
    classList: { toggle() {}, add() {}, remove() {} },
    addEventListener(type, fn) {
      (handlers[type] ||= []).push(fn);
    },
    dispatch(type, event = {}) {
      (handlers[type] || []).forEach((fn) => fn(event));
    },
    appendChild(child) {
      this.children.push(child);
    },
    getContext() {
      return ctx;
    },
  };
}

function getElement(id) {
  if (!elements.has(id)) elements.set(id, makeElement(id));
  return elements.get(id);
}

const document = {
  getElementById: getElement,
  createElement: () => makeElement('created'),
  querySelectorAll: () => [],
  addEventListener(type, fn) {
    (documentListeners[type] ||= []).push(fn);
  },
};

const window = {
  addEventListener(type, fn) {
    (windowListeners[type] ||= []).push(fn);
  },
};

const sandbox = {
  console,
  document,
  window,
  localStorage: { getItem: () => '1', setItem() {} },
  performance: { now: () => now },
  requestAnimationFrame(fn) {
    nextFrame = fn;
    return 1;
  },
  cancelAnimationFrame() {
    nextFrame = null;
  },
  setTimeout() {
    return 0;
  },
};

vm.createContext(sandbox);
vm.runInContext(source, sandbox, { filename: 'game-bundle.js' });
(documentListeners.DOMContentLoaded || []).forEach((fn) => fn());
getElement('btn-start-race').dispatch('click');

function key(type, keyValue) {
  (windowListeners[type] || []).forEach((fn) => fn({ key: keyValue, preventDefault() {} }));
}

let heldKey = null;
let frames = 0;
for (; frames < 9000 && nextFrame; frames++) {
  const phase = Math.floor(frames / 90) % 4;
  const desired = phase === 0 ? 'ArrowLeft' : phase === 1 ? 'ArrowRight' : null;
  if (desired !== heldKey) {
    if (heldKey) key('keyup', heldKey);
    if (desired) key('keydown', desired);
    heldKey = desired;
  }
  const callback = nextFrame;
  nextFrame = null;
  now += 1000 / 60;
  callback(now);
}

if (heldKey) key('keyup', heldKey);
if (drawCalls < 10000) throw new Error(`Too few drawing calls: ${drawCalls}`);
if (!getElement('results-title').textContent) {
  throw new Error(`Race did not reach results after ${frames} frames`);
}

console.log(`Render smoke passed: ${frames} frames, ${drawCalls} drawing calls`);
console.log(`Results screen: ${getElement('results-title').textContent}`);
