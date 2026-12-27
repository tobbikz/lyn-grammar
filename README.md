# lyn-grammar

Editor grammar for Lyn. This repository is the grammar. The Lyn repository stays Lyn and assembly.

## What it covers

- module: `m/name`
- function: `f/name`
- match: `#x{..}` and `?`
- list: `[..]`
- map: `map_new`, `map_set`, `map_or`
- effects: `/io`, `/fs`, `/net`, `/ffi`
- comments: `//`

`samples/highlight.lyn` has one of each.

## Neovim and Vim

```bash
nvim -u NONE -c 'set runtimepath+=/path/to/lyn-grammar' -c 'syntax on' -c 'edit samples/highlight.lyn'
```

`ftdetect/lyn.vim` sets the type of a `.lyn` file. `syntax/lyn.vim` is the grammar.

The check that Neovim gives a highlight group to each of those is:

```bash
nvim --headless -u NONE -c 'set runtimepath+=.' -c 'syntax on' -c 'filetype on' -c 'edit samples/highlight.lyn' -c 'luafile check.lua' -c 'qa!'
```

## TextMate

`grammars/lyn.tmLanguage.json` is the same grammar for an editor that reads TextMate.
