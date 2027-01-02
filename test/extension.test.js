const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const lyn = process.env.LYN || 'lyn';
const messages = [];
let provider = null;
let config = {};

class Range {
  constructor(start, end) {
    this.start = start;
    this.end = end;
  }
}

const fakeVscode = {
  languages: {
    registerDocumentFormattingEditProvider(_selector, value) {
      provider = value;
      return { dispose() {} };
    },
  },
  workspace: {
    getConfiguration() {
      return {
        get(key, defaultValue) {
          return Object.prototype.hasOwnProperty.call(config, key) ? config[key] : defaultValue;
        },
      };
    },
  },
  window: {
    showErrorMessage(message) {
      messages.push(message);
    },
  },
  Range,
  TextEdit: {
    replace(range, newText) {
      return { range, newText };
    },
  },
};

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return fakeVscode;
  return originalLoad.call(this, request, parent, isMain);
};
const { activate } = require('../extension');
Module._load = originalLoad;

activate({ subscriptions: [] });

function workspace() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'lyn-extension-'));
}

function documentFor(filePath, text) {
  return {
    uri: { scheme: 'file', fsPath: filePath },
    getText() {
      return text;
    },
    positionAt(offset) {
      return offset;
    },
  };
}

test('the extension registers a formatter for lyn', () => {
  assert.ok(provider);
});

test('Document Formatting returns lyn --fmt edits for a compact file', async () => {
  config = { 'format.enable': true, executable: lyn };
  const directory = workspace();
  fs.writeFileSync(path.join(directory, 'dep.lyn'), 'm/dep\n.f/hello()>S{^"hi"}\n', 'utf8');
  const input = 'm/app\ni/dep\nf/main()>U/io{  print(  hello()  )   }\n';
  const edits = await provider.provideDocumentFormattingEdits(
    documentFor(path.join(directory, 'main.lyn'), input),
    {},
    { isCancellationRequested: false }
  );
  assert.equal(edits.length, 1);
  assert.equal(edits[0].newText, 'm/app\ni/dep\nf/main()>U/io{print(hello())}\n');
  assert.equal(edits[0].range.start, 0);
  assert.equal(edits[0].range.end, input.length);
});

test('Document Formatting leaves an easy file unchanged', async () => {
  config = { 'format.enable': true, executable: lyn };
  const directory = workspace();
  const input = 'fn main() uses io {\n    print("inside main")\n}\n';
  const edits = await provider.provideDocumentFormattingEdits(
    documentFor(path.join(directory, 'main.lyn'), input),
    {},
    { isCancellationRequested: false }
  );
  assert.deepEqual(edits, []);
});

test('lyn.format.enable false disables formatting', async () => {
  config = { 'format.enable': false, executable: lyn };
  const directory = workspace();
  const input = 'm/app\nf/main()>U/io{  print(1)  }\n';
  const edits = await provider.provideDocumentFormattingEdits(
    documentFor(path.join(directory, 'main.lyn'), input),
    {},
    { isCancellationRequested: false }
  );
  assert.deepEqual(edits, []);
});

test('a missing executable reports the lyn.executable setting', async () => {
  config = { 'format.enable': true, executable: 'lyn-executable-that-does-not-exist' };
  messages.length = 0;
  const directory = workspace();
  const input = 'm/app\nf/main()>U/io{print(1)}\n';
  const edits = await provider.provideDocumentFormattingEdits(
    documentFor(path.join(directory, 'main.lyn'), input),
    {},
    { isCancellationRequested: false }
  );
  assert.deepEqual(edits, []);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /Lyn formatter:/);
  assert.match(messages[0], /lyn\.executable/);
});
