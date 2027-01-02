const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

// A small LSP client for `lyn lsp` (#725): Content-Length JSON-RPC over stdio.
class LynLspClient {
  constructor(options = {}) {
    this.executable = options.executable || 'lyn';
    this.cwd = options.cwd || undefined;
    this.onDiagnostics = options.onDiagnostics || (() => {});
    this.onError = options.onError || (() => {});
    this.proc = null;
    this.buffer = Buffer.alloc(0);
    this.nextId = 1;
    this.pending = new Map();
    this.documents = new Map();
    this.opened = new Set();
    this.initialized = false;
    this.wasInitialized = false;
    this.starting = null;
    this.stopping = false;
    this.stderr = '';
  }

  startProcess() {
    return new Promise((resolve, reject) => {
      let child;
      try {
        child = spawn(this.executable, ['lsp'], {
          cwd: this.cwd,
          windowsHide: true,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
      } catch (error) {
        reject(error);
        return;
      }
      this.proc = child;
      this.stderr = '';
      child.stdout.on('data', (chunk) => this.onData(chunk));
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk) => {
        this.stderr += chunk;
      });
      child.stdin.on('error', () => {});
      child.once('spawn', () => resolve(child));
      child.on('error', (error) => {
        this.failPending(error);
        if (this.proc === child) this.proc = null;
        reject(error);
        if (this.initialized && !this.stopping) this.onError(error);
      });
      child.on('exit', (code, signal) => {
        if (this.proc === child) this.proc = null;
        const error = new Error(`lyn lsp exited with ${signal || code}`);
        this.failPending(error);
        this.initialized = false;
        if (!this.stopping && this.wasInitialized) this.onError(error);
        this.wasInitialized = false;
      });
    });
  }

  failPending(error) {
    for (const entry of this.pending.values()) entry.reject(error);
    this.pending.clear();
  }

  onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd < 0) return;
      const header = this.buffer.slice(0, headerEnd).toString('ascii');
      const match = /content-length:\s*(\d+)/i.exec(header);
      if (!match) {
        this.buffer = this.buffer.slice(headerEnd + 4);
        continue;
      }
      const length = Number(match[1]);
      const start = headerEnd + 4;
      if (this.buffer.length < start + length) return;
      const body = this.buffer.slice(start, start + length).toString('utf8');
      this.buffer = this.buffer.slice(start + length);
      let message;
      try {
        message = JSON.parse(body);
      } catch (_) {
        continue;
      }
      this.handle(message);
    }
  }

  handle(message) {
    if (message.method === 'textDocument/publishDiagnostics') {
      this.onDiagnostics(message.params);
      return;
    }
    if (message.id !== undefined && message.id !== null && this.pending.has(message.id)) {
      const entry = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) {
        entry.reject(new Error(message.error.message || 'language server error'));
      } else {
        entry.resolve(message.result);
      }
      return;
    }
    if (message.id !== undefined && message.id !== null && message.method) {
      try {
        this.write({
          jsonrpc: '2.0',
          id: message.id,
          error: { code: -32601, message: 'method not found' },
        });
      } catch (_) {
        // The server closed meanwhile.
      }
    }
  }

  write(message) {
    if (!this.proc || !this.proc.stdin || !this.proc.stdin.writable) {
      throw new Error('lyn lsp is not running');
    }
    const body = Buffer.from(JSON.stringify(message), 'utf8');
    const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii');
    this.proc.stdin.write(Buffer.concat([header, body]));
  }

  sendRequest(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      try {
        this.write({ jsonrpc: '2.0', id, method, params });
      } catch (error) {
        this.pending.delete(id);
        reject(error);
      }
    });
  }

  notify(method, params) {
    this.write({ jsonrpc: '2.0', method, params });
  }

  async ensureStarted() {
    if (this.initialized) return;
    if (!this.starting) {
      this.starting = (async () => {
        try {
          await this.startProcess();
          const rootPath = this.cwd || process.cwd();
          await this.sendRequest('initialize', {
            processId: process.pid,
            rootUri: pathToFileURL(rootPath).href,
            capabilities: {
              textDocument: { synchronization: { didSave: true }, definition: {} },
            },
          });
          this.initialized = true;
          this.wasInitialized = true;
          this.starting = null;
          this.notify('initialized', {});
          const docs = Array.from(this.documents.entries());
          this.documents.clear();
          this.opened.clear();
          for (const [uri, info] of docs) {
            this.documents.set(uri, info);
            this.opened.add(uri);
            this.notify('textDocument/didOpen', {
              textDocument: {
                uri,
                languageId: 'lyn',
                version: info.version,
                text: info.text,
              },
            });
          }
        } catch (error) {
          this.starting = null;
          this.stopProcess();
          throw error;
        }
      })();
    }
    await this.starting;
  }

  stopProcess() {
    if (this.proc) {
      const child = this.proc;
      this.proc = null;
      try {
        child.kill();
      } catch (_) {
        // Already gone.
      }
    }
    this.initialized = false;
    this.wasInitialized = false;
    this.buffer = Buffer.alloc(0);
    this.opened.clear();
    this.failPending(new Error('lyn lsp stopped'));
  }

  async stop() {
    this.stopping = true;
    if (this.proc && this.initialized) {
      try {
        const closed = new Promise((resolve) => {
          if (!this.proc) {
            resolve();
            return;
          }
          this.proc.once('exit', resolve);
        });
        await Promise.race([
          this.sendRequest('shutdown', null).catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 500)),
        ]);
        try {
          this.notify('exit', null);
        } catch (_) {
          // The server already exited.
        }
        await Promise.race([closed, new Promise((resolve) => setTimeout(resolve, 500))]);
      } catch (_) {
        // Fall through to kill.
      }
    }
    this.stopProcess();
    this.starting = null;
    this.stopping = false;
  }

  async openDocument(uri, text) {
    if (!this.initialized) {
      this.documents.set(uri, { text, version: 1 });
      await this.ensureStarted();
      return;
    }
    if (this.opened.has(uri)) {
      await this.changeDocument(uri, text);
      return;
    }
    this.documents.set(uri, { text, version: 1 });
    this.opened.add(uri);
    this.notify('textDocument/didOpen', {
      textDocument: { uri, languageId: 'lyn', version: 1, text },
    });
  }

  async changeDocument(uri, text) {
    const previous = this.documents.get(uri) || { text: '', version: 0 };
    const version = previous.version + 1;
    this.documents.set(uri, { text, version });
    if (!this.initialized) {
      await this.ensureStarted();
      return;
    }
    if (!this.opened.has(uri)) {
      this.opened.add(uri);
      this.notify('textDocument/didOpen', {
        textDocument: { uri, languageId: 'lyn', version, text },
      });
      return;
    }
    this.notify('textDocument/didChange', {
      textDocument: { uri, version },
      contentChanges: [{ text }],
    });
  }

  async saveDocument(uri) {
    if (!this.initialized) return;
    if (!this.opened.has(uri)) return;
    this.notify('textDocument/didSave', { textDocument: { uri } });
  }

  async closeDocument(uri) {
    this.documents.delete(uri);
    if (this.initialized && this.opened.has(uri)) {
      this.opened.delete(uri);
      this.notify('textDocument/didClose', { textDocument: { uri } });
    }
  }

  async definition(uri, position, text) {
    if (!this.initialized || !this.opened.has(uri)) {
      if (typeof text === 'string') await this.openDocument(uri, text);
      else await this.ensureStarted();
    } else if (typeof text === 'string' && this.documents.get(uri).text !== text) {
      await this.changeDocument(uri, text);
    }
    return this.sendRequest('textDocument/definition', {
      textDocument: { uri },
      position,
    });
  }
}

module.exports = { LynLspClient };
