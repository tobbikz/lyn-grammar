const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL, fileURLToPath } = require('node:url');

const lyn = process.env.LYN || 'lyn';
let definitionProvider = null;
let config = {};
const messages = [];
const diagnostics = new Map();
const watchers = [];
let onOpen = null;
let onChange = null;
let onClose = null;
let onConfig = null;
let workspaceFolder = null;

class Range {
  constructor(a, b, c, d) {
    if (typeof a === 'number') {
      this.start = { line: a, character: b };
      this.end = { line: c, character: d };
    } else {
      this.start = a;
      this.end = b;
    }
  }
}

class Diagnostic {
  constructor(range, message, severity) {
    this.range = range;
    this.message = message;
    this.severity = severity;
  }
}

class Location {
  constructor(uri, range) {
    this.uri = uri;
    this.range = range;
  }
}

class Uri {
  constructor(value) {
    this.value = value;
    this.scheme = value.startsWith('file://') ? 'file' : '';
    this.fsPath = value.startsWith('file://') ? fileURLToPath(value) : value;
  }

  toString() {
    return this.value;
  }

  static parse(value) {
    return new Uri(value);
  }
}

function uriFor(filePath) {
  return new Uri(pathToFileURL(filePath).href);
}

function notifyWatchers() {
  for (const watch of watchers.slice()) watch();
}

const collection = {
  set(uri, list) {
    diagnostics.set(uri.toString(), list);
    notifyWatchers();
  },
  delete(uri) {
    diagnostics.delete(uri.toString());
    notifyWatchers();
  },
  clear() {
    diagnostics.clear();
    notifyWatchers();
  },
  dispose() {},
};

const fakeVscode = {
  languages: {
    registerDocumentFormattingEditProvider() {
      return { dispose() {} };
    },
    registerDefinitionProvider(_selector, value) {
      definitionProvider = value;
      return { dispose() {} };
    },
    createDiagnosticCollection() {
      return collection;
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
    onDidOpenTextDocument(handler) {
      onOpen = handler;
      return { dispose() {} };
    },
    onDidChangeTextDocument(handler) {
      onChange = handler;
      return { dispose() {} };
    },
    onDidSaveTextDocument() {
      return { dispose() {} };
    },
    onDidCloseTextDocument(handler) {
      onClose = handler;
      return { dispose() {} };
    },
    onDidChangeConfiguration(handler) {
      onConfig = handler;
      return { dispose() {} };
    },
    getWorkspaceFolder() {
      return workspaceFolder ? { uri: { fsPath: workspaceFolder } } : undefined;
    },
    textDocuments: [],
  },
  window: {
    showErrorMessage(message) {
      messages.push(message);
    },
    showWarningMessage(message) {
      messages.push(message);
    },
  },
  Range,
  Location,
  Diagnostic,
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  Uri,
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
const { activate, deactivate } = require('../extension');
Module._load = originalLoad;

activate({ subscriptions: [] });

function waitForDiagnostics(uri, predicate, timeout = 15000) {
  const key = uri.toString();
  return new Promise((resolve, reject) => {
    const check = () => {
      const list = diagnostics.get(key);
      if (list && predicate(list)) {
        cleanup();
        resolve(list);
      }
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(
        `timed out waiting for diagnostics of ${key}; got ${JSON.stringify(diagnostics.get(key))}`
      ));
    }, timeout);
    function cleanup() {
      clearTimeout(timer);
      const index = watchers.indexOf(check);
      if (index >= 0) watchers.splice(index, 1);
    }
    watchers.push(check);
    check();
  });
}

function workspace() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'lyn-lsp-ext-'));
}

function documentFor(filePath, text) {
  return {
    uri: uriFor(filePath),
    languageId: 'lyn',
    text,
    getText() {
      return this.text;
    },
  };
}

test('the extension publishes lyn lsp diagnostics and answers go to definition', async () => {
  config = { executable: lyn, 'lsp.enable': true };
  messages.length = 0;
  const directory = workspace();
  workspaceFolder = directory;
  const helperPath = path.join(directory, 'src', 'helper.lyn');
  const mainPath = path.join(directory, 'main.lyn');
  fs.mkdirSync(path.join(directory, 'src'), { recursive: true });
  fs.writeFileSync(helperPath, 'm/helper\n.f/greet(name:S)>S{\n  ^str_concat("hi ",name)\n}\n', 'utf8');
  const mainText = [
    'm/main',
    'i/helper',
    'f/main()>U/io{',
    '  print(helper.greet("Ana"))',
    '  print(nope)',
    '}',
    '',
  ].join('\n');
  const fixedText = [
    'm/main',
    'i/helper',
    'f/main()>U/io{',
    '  print(helper.greet("Ana"))',
    '}',
    '',
  ].join('\n');
  fs.writeFileSync(mainPath, mainText, 'utf8');

  const mainDoc = documentFor(mainPath, mainText);
  assert.ok(onOpen);
  assert.ok(definitionProvider);
  onOpen(mainDoc);

  const first = await waitForDiagnostics(mainDoc.uri, (list) => list.length > 0);
  assert.equal(first.length, 1);
  assert.equal(first[0].range.start.line, 4);
  assert.equal(first[0].range.start.character, 8);
  assert.equal(first[0].message.includes('nope'), true);
  assert.equal(first[0].code, 'E311');
  assert.equal(first[0].source, 'lyn');
  assert.equal(first[0].severity, 0);

  const locations = await definitionProvider.provideDefinition(mainDoc, { line: 3, character: 16 });
  assert.equal(locations.length, 1);
  assert.equal(locations[0].uri.fsPath, helperPath);
  assert.equal(locations[0].range.start.line, 1);
  assert.equal(locations[0].range.start.character, 3);

  mainDoc.text = fixedText;
  onChange({ document: mainDoc });
  const cleared = await waitForDiagnostics(mainDoc.uri, (list) => list.length === 0);
  assert.deepEqual(cleared, []);

  const uniPath = path.join(directory, 'año.lyn');
  const uniText = [
    'm/uni',
    'f/twice(x:I)>I{^x*2}',
    'f/main()>U/io{',
    '  s:=str_concat("😀",nope)',
    '  print(twice(2))',
    '}',
    '',
  ].join('\n');
  fs.writeFileSync(uniPath, uniText, 'utf8');
  const uniDoc = documentFor(uniPath, uniText);
  onOpen(uniDoc);
  const uniDiags = await waitForDiagnostics(uniDoc.uri, (list) => list.length > 0);
  assert.equal(uniDiags.length, 1);
  assert.equal(uniDiags[0].range.start.line, 3);
  assert.equal(uniDiags[0].range.start.character, 21);
  const uniLocations = await definitionProvider.provideDefinition(uniDoc, { line: 4, character: 10 });
  assert.equal(uniLocations.length, 1);
  assert.equal(uniLocations[0].uri.fsPath, uniPath);
  assert.equal(uniLocations[0].range.start.line, 1);
  assert.equal(uniLocations[0].range.start.character, 2);

  onClose(uniDoc);
  assert.equal(diagnostics.has(uniDoc.uri.toString()), false);
  onClose(mainDoc);
  assert.equal(diagnostics.has(mainDoc.uri.toString()), false);
  await deactivate();
});

test('a missing lyn executable reports the lyn.executable setting for the language server', async () => {
  config = { executable: 'lyn-executable-that-does-not-exist', 'lsp.enable': true };
  messages.length = 0;
  const directory = workspace();
  workspaceFolder = directory;
  const filePath = path.join(directory, 'main.lyn');
  const text = 'm/main\nf/main()>U/io{print(1)}\n';
  fs.writeFileSync(filePath, text, 'utf8');
  activate({ subscriptions: [] });
  assert.ok(onConfig);
  onConfig({ affectsConfiguration: (key) => key.startsWith('lyn.') });
  const doc = documentFor(filePath, text);
  onOpen(doc);
  for (let i = 0; i < 100 && messages.length === 0; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(messages.length, 1);
  assert.match(messages[0], /Lyn language server:/);
  assert.match(messages[0], /lyn\.executable/);
  await deactivate();
});
