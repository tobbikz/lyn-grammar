local function at(line, col)
  local id = vim.fn.synID(line, col, 1)
  return vim.fn.synIDattr(id, "name")
end

local files = {
  {
    path = "samples/highlight.lyn",
    checks = {
      {"comment", 1, 1, "lynComment"},
      {"module", 2, 1, "lynModule"},
      {"function", 5, 1, "lynFunction"},
      {"list", 6, 7, "lynList"},
      {"map", 7, 10, "lynMap"},
      {"match", 8, 3, "lynMatch"},
      {"effect", 5, 17, "lynEffect"},
      {"text", 9, 11, "lynText"},
    },
  },
  {
    path = "samples/easy.lyn",
    checks = {
      {"comment", 1, 1, "lynComment"},
      {"module", 2, 1, "lynKeyword"},
      {"import", 3, 1, "lynKeyword"},
      {"struct", 5, 1, "lynKeyword"},
      {"type", 5, 8, "lynType"},
      {"enum", 6, 1, "lynKeyword"},
      {"enum-name", 6, 6, "lynType"},
      {"public", 8, 1, "lynKeyword"},
      {"fn", 8, 8, "lynKeyword"},
      {"function", 8, 11, "lynFunction"},
      {"uses", 8, 19, "lynKeyword"},
      {"effect", 8, 24, "lynEffect"},
      {"if", 9, 5, "lynKeyword"},
      {"true", 9, 8, "lynBoolean"},
      {"for", 10, 5, "lynKeyword"},
      {"number", 10, 14, "lynNumber"},
      {"print", 10, 21, "lynBuiltin"},
      {"switch", 11, 5, "lynKeyword"},
      {"case", 12, 9, "lynKeyword"},
      {"default", 13, 9, "lynKeyword"},
      {"while", 18, 5, "lynKeyword"},
      {"operator", 18, 30, "lynOperator"},
      {"constructor", 19, 9, "lynType"},
      {"string", 20, 11, "lynText"},
      {"call", 21, 5, "lynBuiltin"},
      {"len", 21, 16, "lynBuiltin"},
      {"list", 21, 20, "lynList"},
      {"list-number", 21, 21, "lynNumber"},
    },
  },
}

local bad = 0
for _, file in ipairs(files) do
  vim.cmd("edit " .. vim.fn.fnameescape(file.path))
  if vim.bo.filetype ~= "lyn" then
    print(file.path, "ft", vim.bo.filetype)
    bad = bad + 1
  end
  for _, c in ipairs(file.checks) do
    local got = at(c[2], c[3])
    print(file.path, c[1], got)
    if got ~= c[4] then
      print("  expected", c[4])
      bad = bad + 1
    end
  end
  print(file.path, "ft", vim.bo.filetype)
end
if bad > 0 or vim.bo.filetype ~= "lyn" then
  vim.cmd("cq")
end
