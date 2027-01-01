const vscode = require('vscode');
const os = require('os');
const path = require('path');
const { formatText } = require('./formatter');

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

function deactivate() {}

module.exports = { activate, deactivate };
