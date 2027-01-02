const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { formatText } = require('../formatter');

const lyn = process.env.LYN || 'lyn';

function workspace() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'lyn-formatter-'));
}

test('formats a compact file and keeps a local import working', async () => {
  const directory = workspace();
  fs.writeFileSync(
    path.join(directory, 'dep.lyn'),
    'm/dep\n.f/hello()>S{^"hi"}\n',
    'utf8'
  );
  const input = 'm/app\ni/dep\nf/main()>U/io{  print(  hello()  )   }\n';
  const result = await formatText(input, {
    directory,
    basename: 'main.lyn',
    cwd: directory,
    executable: lyn,
  });
  assert.equal(result.cancelled, false);
  assert.equal(result.text, 'm/app\ni/dep\nf/main()>U/io{print(hello())}\n');
});

test('leaves an easy file as its author wrote it', async () => {
  const directory = workspace();
  const input = 'fn main() uses io {\n    print("inside main")\n}\n';
  const result = await formatText(input, {
    directory,
    basename: 'main.lyn',
    cwd: directory,
    executable: lyn,
  });
  assert.equal(result.cancelled, false);
  assert.equal(result.text, input);
});

test('reports a missing executable as an error', async () => {
  const directory = workspace();
  await assert.rejects(
    formatText('m/app\nf/main()>U/io{print(1)}\n', {
      directory,
      basename: 'main.lyn',
      cwd: directory,
      executable: 'lyn-executable-that-does-not-exist',
    }),
    /ENOENT/
  );
});
