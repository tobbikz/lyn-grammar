const vscode = require('vscode');
const os = require('os');
const path = require('path');
const { formatText } = require('./formatter');
const { LynLspClient } = require('./lsp');

let client = null;
let collection = null;
let reportedServerError = false;
const pendingChanges = new Map();

function activate(context) {
  context.subscriptions.push(
    vscode.languages.registerDocumentFormattingEditProvider(
      { language: 'lyn' },
      {
        provideDocumentFormattingEdits(document, _options, token) {
          return formatDocument(document, token);
        },
      }
    )
  );

  if (vscode.languages.registerDefinitionProvider) {
    context.subscriptions.push(
      vscode.languages.registerDefinitionProvider(
        { language: 'lyn' },
        {
          provideDefinition(document, position) {
            return provideDefinition(document, position);
          },
        }
      )
    );
  }

  if (vscode.languages.createDiagnosticCollection) {
    collection = vscode.languages.createDiagnosticCollection('lyn');
    context.subscriptions.push(collection);
  }

  const listeners = [
    [vscode.workspace.onDidOpenTextDocument, openLynDocument],
    [vscode.workspace.onDidChangeTextDocument, onDocumentChange],
    [vscode.workspace.onDidSaveTextDocument, onDocumentSave],
    [vscode.workspace.onDidCloseTextDocument, onDocumentClose],
    [vscode.workspace.onDidChangeConfiguration, onConfigurationChange],
  ];
  for (const [register, handler] of listeners) {
    if (typeof register === 'function') context.subscriptions.push(register(handler));
  }

  if (Array.isArray(vscode.workspace.textDocuments)) {
    for (const document of vscode.workspace.textDocuments) openLynDocument(document);
  }
}

async function formatDocument(document, token) {
  const config = vscode.workspace.getConfiguration('lyn', document.uri);
  if (!config.get('format.enable', true)) return [];

  const executable = config.get('executable', 'lyn');
  const original = document.getText();
  const isFile = document.uri.scheme === 'file';
  const filePath = isFile ? document.uri.fsPath : null;
  const directory = isFile ? path.dirname(filePath) : os.tmpdir();
  const basename = isFile ? path.basename(filePath) : 'untitled.lyn';

  try {
    const result = await formatText(original, {
      directory,
      basename,
      cwd: directory,
      executable,
      token,
    });
    if (result.cancelled || result.text === original) return [];
    const fullRange = new vscode.Range(
      document.positionAt(0),
      document.positionAt(original.length)
    );
    return [vscode.TextEdit.replace(fullRange, result.text)];
  } catch (error) {
    if (token && token.isCancellationRequested) return [];
    const detail = error && error.message ? error.message : String(error);
    vscode.window.showErrorMessage(
      `Lyn formatter: ${detail}. Check the "lyn.executable" setting.`
    );
    return [];
  }
}

function isLynDocument(document) {
  if (!document) return false;
  if (document.languageId === 'lyn') return true;
  const fsPath = document.uri && document.uri.fsPath;
  return typeof fsPath === 'string' && fsPath.endsWith('.lyn');
}

function lspEnabled(document) {
  const config = vscode.workspace.getConfiguration('lyn', document.uri);
  return config.get('lsp.enable', true);
}

function workspaceRoot(document) {
  if (typeof vscode.workspace.getWorkspaceFolder === 'function') {
    const folder = vscode.workspace.getWorkspaceFolder(document.uri);
    if (folder && folder.uri && folder.uri.fsPath) return folder.uri.fsPath;
  }
  if (document.uri && document.uri.scheme === 'file' && document.uri.fsPath) {
    return path.dirname(document.uri.fsPath);
  }
  return undefined;
}

function reportServerError(error) {
  const detail = error && error.message ? error.message : String(error);
  if (reportedServerError) return;
  reportedServerError = true;
  const message = `Lyn language server: ${detail}. Check the "lyn.executable" setting.`;
  if (vscode.window && typeof vscode.window.showWarningMessage === 'function') {
    vscode.window.showWarningMessage(message);
  } else if (vscode.window && typeof vscode.window.showErrorMessage === 'function') {
    vscode.window.showErrorMessage(message);
  }
}

function diagnosticSeverity(level) {
  const levels = vscode.DiagnosticSeverity || {
    Error: 0,
    Warning: 1,
    Information: 2,
    Hint: 3,
  };
  if (level === 1) return levels.Error;
  if (level === 2) return levels.Warning;
  if (level === 3) return levels.Information !== undefined ? levels.Information : levels.Info;
  return levels.Hint;
}

function publishDiagnostics(params) {
  if (!collection || !params || !params.uri) return;
  const diagnostics = (params.diagnostics || []).map((item) => {
    const range = new vscode.Range(
      item.range.start.line,
      item.range.start.character,
      item.range.end.line,
      item.range.end.character
    );
    const diagnostic = new vscode.Diagnostic(
      range,
      item.message,
      diagnosticSeverity(item.severity)
    );
    if (item.code !== undefined && item.code !== null) diagnostic.code = item.code;
    if (item.source !== undefined && item.source !== null) diagnostic.source = item.source;
    return diagnostic;
  });
  collection.set(vscode.Uri.parse(params.uri), diagnostics);
}

function getClient(document) {
  if (client) return client;
  const config = vscode.workspace.getConfiguration('lyn', document.uri);
  const executable = config.get('executable', 'lyn');
  client = new LynLspClient({
    executable,
    cwd: workspaceRoot(document),
    onDiagnostics: publishDiagnostics,
    onError: reportServerError,
  });
  return client;
}

function openLynDocument(document) {
  if (!isLynDocument(document) || !lspEnabled(document)) return;
  const uri = document.uri.toString();
  const text = document.getText();
  getClient(document)
    .openDocument(uri, text)
    .catch(reportServerError);
}

function onDocumentChange(event) {
  const document = event && event.document;
  if (!isLynDocument(document) || !lspEnabled(document)) return;
  const uri = document.uri.toString();
  const previous = pendingChanges.get(uri);
  if (previous) clearTimeout(previous.timer);
  const timer = setTimeout(() => {
    pendingChanges.delete(uri);
    getClient(document)
      .changeDocument(uri, document.getText())
      .catch(reportServerError);
  }, 120);
  pendingChanges.set(uri, { timer, document });
}

function flushChange(document) {
  const uri = document.uri.toString();
  const pending = pendingChanges.get(uri);
  if (!pending) return null;
  clearTimeout(pending.timer);
  pendingChanges.delete(uri);
  return getClient(document)
    .changeDocument(uri, document.getText())
    .catch(reportServerError);
}

async function provideDefinition(document, position) {
  if (!isLynDocument(document) || !lspEnabled(document)) return null;
  try {
    const uri = document.uri.toString();
    const pending = flushChange(document);
    if (pending) await pending;
    const result = await getClient(document).definition(
      uri,
      { line: position.line, character: position.character },
      document.getText()
    );
    if (!result) return null;
    const locations = Array.isArray(result) ? result : [result];
    return locations.map((location) => new vscode.Location(
      vscode.Uri.parse(location.uri),
      new vscode.Range(
        location.range.start.line,
        location.range.start.character,
        location.range.end.line,
        location.range.end.character
      )
    ));
  } catch (error) {
    reportServerError(error);
    return null;
  }
}

async function onDocumentSave(document) {
  if (!isLynDocument(document) || !lspEnabled(document)) return;
  const pending = flushChange(document);
  if (pending) await pending;
  try {
    await getClient(document).saveDocument(document.uri.toString());
  } catch (error) {
    reportServerError(error);
  }
}

function onDocumentClose(document) {
  if (!isLynDocument(document)) return;
  const uri = document.uri.toString();
  const pending = pendingChanges.get(uri);
  if (pending) {
    clearTimeout(pending.timer);
    pendingChanges.delete(uri);
  }
  if (collection) collection.delete(document.uri);
  if (client) {
    client.closeDocument(uri).catch(() => {});
  }
}

function onConfigurationChange(event) {
  if (!event || typeof event.affectsConfiguration !== 'function') return;
  if (!event.affectsConfiguration('lyn.executable') && !event.affectsConfiguration('lyn.lsp.enable')) {
    return;
  }
  for (const pending of pendingChanges.values()) clearTimeout(pending.timer);
  pendingChanges.clear();
  if (collection) collection.clear();
  if (client) {
    const old = client;
    client = null;
    old.stop().catch(() => {});
  }
  reportedServerError = false;
  if (Array.isArray(vscode.workspace.textDocuments)) {
    for (const document of vscode.workspace.textDocuments) openLynDocument(document);
  }
}

async function deactivate() {
  for (const pending of pendingChanges.values()) clearTimeout(pending.timer);
  pendingChanges.clear();
  if (client) {
    const old = client;
    client = null;
    await old.stop();
  }
}

module.exports = { activate, deactivate };
