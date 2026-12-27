" Vim syntax for Lyn. Covers module, function, match, list, map, effects, and comments.
if exists("b:current_syntax")
  finish
endif

syn match lynComment "//.*$"
syn match lynModule "^m/[A-Za-z_][A-Za-z0-9_]*"
syn match lynFunction "\<f/[A-Za-z_][A-Za-z0-9_]*"
syn match lynMatch "#\<[A-Za-z_][A-Za-z0-9_.]*"
syn match lynMatch "?"
syn region lynList start="\[" end="\]" contains=lynList,lynMap,lynComment,lynText
syn match lynMap "\<map_new\>"
syn match lynMap "\<map_set\>"
syn match lynMap "\<map_or\>"
syn match lynEffect "/\<\(io\|fs\|net\|ffi\)\>"
syn region lynText start=+"+ skip=+\\"+ end=+"+ contains=lynComment

hi def link lynComment Comment
hi def link lynModule Statement
hi def link lynFunction Function
hi def link lynMatch Conditional
hi def link lynList Identifier
hi def link lynMap Type
hi def link lynEffect Special
hi def link lynText String

let b:current_syntax = "lyn"
