const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

function runLynFmt(executable, file, cwd, token, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, ['--fmt', file], { cwd, windowsHide: true });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill();
      } catch (_) {
        // The process already ended.
      }
    }, timeoutMs);
    const subscription =
      token && token.onCancellationRequested
        ? token.onCancellationRequested(() => {
            try {
              child.kill();
            } catch (_) {
              // The process already ended.
            }
          })
        : null;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (data) => {
      stdout += data;
    });
    child.stderr.on('data', (data) => {
      stderr += data;
    });
    child.on('error', (error) => {
      clearTimeout(timer);
      if (subscription) subscription.dispose();
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (subscription) subscription.dispose();
      resolve({
        stdout,
        stderr,
        code,
        timedOut,
        cancelled: Boolean(token && token.isCancellationRequested),
      });
    });
  });
}

function writeTemporaryFile(directory, basename, text) {
  const stem = path.basename(basename, '.lyn') || 'untitled';
  const suffix = `${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  const file = path.join(directory, `.${stem}.fmt-${suffix}.lyn`);
  fs.writeFileSync(file, text, 'utf8');
  return file;
}

// Run `lyn --fmt` on a temporary copy of text. The copy lives beside the
// original file when possible so relative imports resolve.
async function formatText(text, options) {
  const {
    directory,
    basename,
    cwd,
    executable = 'lyn',
    token,
    timeoutMs = 15000,
  } = options;
  let tempFile = null;
  try {
    try {
      tempFile = writeTemporaryFile(directory, basename, text);
    } catch (_) {
      tempFile = writeTemporaryFile(os.tmpdir(), basename, text);
    }
    const result = await runLynFmt(executable, tempFile, cwd, token, timeoutMs);
    if (result.cancelled) return { text, cancelled: true };
    if (result.timedOut) throw new Error('lyn --fmt timed out');
    if (result.code !== 0) {
      const detail = (result.stderr || result.stdout).trim();
      throw new Error(detail || `lyn --fmt exited with code ${result.code}`);
    }
    return { text: result.stdout, cancelled: false };
  } finally {
    if (tempFile) {
      try {
        fs.unlinkSync(tempFile);
      } catch (_) {
        // Already removed.
      }
    }
  }
}

module.exports = { formatText };
