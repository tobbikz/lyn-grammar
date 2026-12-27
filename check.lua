local function at(line, col)
  local id = vim.fn.synID(line, col, 1)
  return vim.fn.synIDattr(id, "name")
end
local checks = {
  {"comment", 1, 1, "lynComment"},
  {"module", 2, 1, "lynModule"},
  {"function", 5, 1, "lynFunction"},
  {"list", 6, 8, "lynList"},
  {"map", 7, 10, "lynMap"},
  {"match", 8, 3, "lynMatch"},
  {"effect", 5, 17, "lynEffect"},
}
local bad = 0
for _, c in ipairs(checks) do
  local got = at(c[2], c[3])
  print(c[1], got)
  if got ~= c[4] then bad = bad + 1 end
end
print("ft", vim.bo.filetype)
if bad > 0 or vim.bo.filetype ~= "lyn" then vim.cmd("cq") end
