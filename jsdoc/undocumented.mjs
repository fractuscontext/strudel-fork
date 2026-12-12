import { readFile } from 'node:fs/promises';
import { dirname, resolve, win32, posix } from 'path';
import { fileURLToPath } from 'url';
import { parse } from 'acorn';
import dependencyTree from 'dependency-tree';
import { platform } from 'node:process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(__dirname, '..');

function getExports(code) {
  // parse it with acorn
  let ast;
  try {
    ast = parse(code, {
      ecmaVersion: 'latest',
      sourceType: 'module',
    });
  } catch (err) {
    return [`acorn parse error: ${err.name}: ${err.messsage}`];
  }

  // find all names exported in the file
  return ast.body
    .filter((node) => node?.type === 'ExportNamedDeclaration')
    .map((node) => {
      const { declaration } = node;
      if (!declaration) {
        // e.g. "export { Fraction, controls }"
        return [];
      }
      switch (declaration.type) {
        case 'VariableDeclaration':
          return declaration.declarations
            .map((d) => {
              switch (d.id.type) {
                case 'Identifier':
                  return d.id.name;
                case 'ObjectPattern':
                  return d.id.properties.map((p) => p.value.name);
                default:
                  return 'unknown declaration: ' + declaration;
              }
            })
            .flat();
        default:
          // FunctionDeclaration, ClassDeclaration
          return declaration.id.name;
      }
    })
    .flat();
}

function isDocumented(name, docs) {
  return docs.find(
    (d) => d.name === name || d.tags?.find((t) => t.title === 'synonyms' && t.value.split(', ').includes(name)),
  );
}

async function getUndocumented(path, docs) {
  try {
    // load the code of pattern.mjs as a string
    const code = await readFile(path, 'utf8');
    return getExports(code).filter((name) => !isDocumented(name, docs));
  } catch (err) {
    return [`parse error: ${err.name}: ${err.message}`];
  }
}

function getPackageRelativePosixPath(path) {
  path = path.replace(packageRoot, '');
  if (platform === 'win32') {
    path = path.replaceAll(win32.sep, posix.sep);
  }
  return path;
}

// read doc.json file
const { docs } = JSON.parse(await readFile(resolve(__dirname, '..', 'doc.json'), 'utf8'));
const excludedFileTypes = /\.json$/;

const paths = dependencyTree.toList({
  filename: 'index.mjs',
  directory: packageRoot,
  filter: (path) => !path.includes('node_modules') && !excludedFileTypes.test(path),
});

const undocumented = Object.fromEntries(
  await Promise.all(paths.map(async (path) => [getPackageRelativePosixPath(path), await getUndocumented(path, docs)])),
);

console.log(JSON.stringify(undocumented, null, 2));
