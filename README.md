# lyn-grammar

Editor support for Lyn. This repository holds the shared editor grammar and the VS Code extension. The Lyn repository stays Lyn and assembly.

## What it covers

- Compact form: module `m/`, import `i/`, function `f/`, record/enum `r/` and `e/`, match `#x{..}` and `?`, return `^`, contracts `@pre`/`@post`/`@fuel`, effects `/io`, `/fs`, `/net`, `/ffi`, lists and builtins.
- Easy form: `module`, `import`, `fn`, `struct`, `enum`, `public`, `let`, `if`/`else`, `while`, `for`/`in`, `switch`/`case`/`default`, `return`, `break`, `continue`, `try`, `uses`/`pure`, contracts, types, numbers, booleans, `none`, operators and builtins.
- Comments `//` and `///`, strings with escapes and `{expr}` interpolation.

## VS Code

The repository root is the extension `tobbikz.lyn`. It contributes:

- language id `lyn` for `.lyn` files, with comments, brackets, auto-closing pairs, indentation and folding markers (`language-configuration.json`)
- the TextMate grammar in `grammars/lyn.tmLanguage.json`
- the Lyn turtle as the language's default file icon on light and dark themes, drawn on a 16×16 pixel grid (scaled ×2 to 32×32 PNGs) on a transparent background from `docs/art/turtle.svg` with the Lyn palette: `icons/lyn-light.png` uses outline `#2F6B4F`, scutes and feet `#7FA86A`, head and legs `#B0C68A`, eyes `#161816`; `icons/lyn-dark.png` uses outline `#7FA86A`, scutes and head `#B0C68A`, feet `#E8DCBA`, eyes `#161816`; the extension icon is the Lyn profile turtle (`icons/icon.png`)
- snippets for the easy form (`fn`, `main`, `struct`, `enum`, `if`, `for`, `switch`)
- Document Formatting with `lyn --fmt` (`formatter.js`, `extension.js`); `[lyn]` defaults `editor.defaultFormatter` to `tobbikz.lyn` and `editor.formatOnSave` to `true`
- Language Server client for `lyn lsp` (`lsp.js`, `extension.js`): it starts `lyn lsp` on standard input and output, opens and changes documents, publishes `lyn --check` errors as diagnostics on the line and column that `--check` reports, clears them on `didClose`, and answers Go to Definition for functions in the file or in a module of the same project. Autocomplete and rename are the next step named in #725 of `tobbikz/Lyn`; the server is written in Lyn

To install it from a checkout, build a VSIX and install it:

```sh
npx @vscode/vsce package
code --install-extension lyn-0.1.0.vsix
```

Reload VS Code. During development, `code --extensionDevelopmentPath=.` opens an Extension Development Host.

Settings:

- `lyn.executable` (default `lyn`): the `lyn` binary used by Document Formatting and by the language server. Point it at `/path/to/Lyn/target/debug/lyn` for a source checkout, because older `lyn` binaries in `PATH` do not read the easy form and do not have `lyn lsp`.
- `lyn.format.enable` (default `true`): turn Document Formatting off.
- `lyn.lsp.enable` (default `true`): turn the `lyn lsp` diagnostics and Go to Definition client off.

Document Formatting copies the buffer to a temporary `.lyn` file beside the document (so relative imports resolve), runs `lyn --fmt` on it, and applies its stdout as edits. A compact file is formatted; an easy file is returned unchanged for now (see `docs/EASY.md` in Lyn and #1227).

The language server is `lyn lsp`, written in Lyn in `tobbikz/Lyn` (#725). This extension only contains its editor client, never a server in another language. It sends full document text on open, change and save, and maps `publishDiagnostics` to a `DiagnosticCollection`. Errors appear on the line and UTF-16 column reported by `lyn --check --json`. Go to Definition asks for `textDocument/definition` and resolves `.f/name(`, `f/name(`, `fn name(` and `mod.fn` in the same project.

## Neovim and Vim

```sh
nvim -u NONE -c 'set runtimepath+=/path/to/lyn-grammar' -c 'syntax on' -c 'edit samples/easy.lyn'
```

`ftdetect/lyn.vim` sets the type of a `.lyn` file. `syntax/lyn.vim` is the grammar for both forms.

The check that Neovim gives the expected highlight group in both samples is:

```sh
nvim --headless -u NONE -c 'set runtimepath+=.' -c 'syntax on' -c 'filetype on' -c 'luafile check.lua' -c 'qa!'
```

`check.lua` opens `samples/highlight.lyn` (compact) and `samples/easy.lyn` (easy), prints the group at each checked position, and exits non-zero if one is wrong.

## TextMate

`grammars/lyn.tmLanguage.json` is the grammar for editors that read TextMate grammars (VS Code, TextMate, Sublime Text, and others). Its scope is `source.lyn`, and it covers both Lyn forms.

## Tests

```sh
LYN=/path/to/Lyn/target/debug/lyn node --test test/formatter.test.js test/extension.test.js test/lsp.test.js
nvim --headless -u NONE -c 'set runtimepath+=.' -c 'syntax on' -c 'filetype on' -c 'luafile check.lua' -c 'qa!'
```

The formatter tests check that a compact file with a local import is formatted, an easy file is unchanged, a missing executable is reported as an error, `lyn.format.enable` disables formatting, and the extension returns those edits through its formatter provider. The language server tests start the real `lyn lsp` through a fake `vscode` module: they check that an error in `main.lyn` is published on line 4, character 8, that a change clears it, that Go to Definition jumps to `src/helper.lyn` line 1, character 3, that a file named `año.lyn` reports the UTF-16 column after an emoji, and that a missing executable reports the `lyn.executable` setting.
