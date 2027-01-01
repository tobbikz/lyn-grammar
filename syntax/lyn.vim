" Vim syntax for Lyn. Covers the compact form and the easy form.
if exists("b:current_syntax")
  finish
endif

" Compact form
syn match lynModule "\<m/[A-Za-z_][A-Za-z0-9_]*"
syn match lynModule "\<i/[A-Za-z_][A-Za-z0-9_]*"
syn match lynFunction "\<f/[A-Za-z_][A-Za-z0-9_]*"
syn match lynType "\<[re]/[A-Za-z_][A-Za-z0-9_]*"
syn match lynMatch "#\<[A-Za-z_][A-Za-z0-9_.]*"
syn match lynMatch "?"

" Easy form words
syn keyword lynKeyword fn struct enum import module public let
syn keyword lynKeyword if else while for in switch case default
syn keyword lynKeyword return break continue try
syn keyword lynKeyword pure requires ensures fuel
syn keyword lynBoolean true false none
syn keyword lynWordOperator and or not
syn keyword lynType int float string bool void list map func json tensor Option Result Verified Inferred Tainted
syn match lynType "\<[A-Z][A-Za-z0-9_]*\>"
syn match lynFunction "\%(fn\s\+\)\@<=[A-Za-z_][A-Za-z0-9_]*"

" Builtins and libraries
syn match lynBuiltin "\<map_[a-z_][A-Za-z0-9_]*\>"
syn match lynBuiltin "\<str_[a-z_][A-Za-z0-9_]*\>"
syn match lynBuiltin "\<list_[a-z_][A-Za-z0-9_]*\>"
syn match lynBuiltin "\<io_[a-z_][A-Za-z0-9_]*\>"
syn match lynBuiltin "\<sys\.[a-z_][A-Za-z0-9_]*\>"
syn match lynBuiltin "\<\(print\|len\|contains\|upper\|lower\|split\|trim\|join\|replace\|or_else\|get\|get_or\|push\)\>"
syn match lynMap "\<map_new\>"
syn match lynMap "\<map_set\>"
syn match lynMap "\<map_or\>"

" Literals and operators
syn match lynNumber "\<[0-9]\+\(\.[0-9]\+\)\?\>"
syn match lynOperator ":=\|=>\|->\|\.\.\|==\|!=\|<=\|>=\|&&\|||\|+=\|-=\|\*=\|/=\|%=\|++\|--\|[+\-*/%<>=!~@|:]"

" Comments and effects win over the single / operator
syn match lynComment "//.*$"
syn match lynEffect "/\<\(io\|fs\|net\|ffi\)\>"
syn match lynEffect "\<\(io\|fs\|net\|ffi\)\>" contained
syn region lynUses matchgroup=lynKeyword start="\<uses\>" end="\ze{\|$" contains=lynEffect

" Text and lists
syn region lynText start=+"+ skip=+\\\\.+ end=+"+ contains=lynInterp
syn region lynInterp start="{" end="}" contained contains=lynNumber,lynKeyword,lynType,lynBuiltin
syn region lynList start="\[" end="\]" contains=lynList,lynMap,lynComment,lynText,lynNumber,lynKeyword,lynType,lynBuiltin

hi def link lynComment Comment
hi def link lynModule Statement
hi def link lynFunction Function
hi def link lynMatch Conditional
hi def link lynList Identifier
hi def link lynMap Type
hi def link lynEffect Special
hi def link lynText String
hi def link lynInterp Special
hi def link lynKeyword Keyword
hi def link lynBoolean Constant
hi def link lynWordOperator Operator
hi def link lynType Type
hi def link lynBuiltin Function
hi def link lynNumber Number
hi def link lynOperator Operator

let b:current_syntax = "lyn"
