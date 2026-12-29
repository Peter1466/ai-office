// What the shipped source can run, contact and load, read from the source itself: node --test scripts/reach.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { PROGRAMS, run } from '../server/run.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const FOLDERS = ['server', 'shared', 'client', 'game']
const ENTRIES = ['index.server.ts', 'index.client.tsx', 'office.html']
// Built from game/ and office.html, and holds three.js, whose unused loaders do mention fetch
const BUILT = 'client/page.ts'
const RUNNER = 'server/run.ts', FETCHER = 'server/update.ts'
const ADDRESS = 'https://raw.githubusercontent.com/Peter1466/ai-office/main/package.json'
const MODULES = new Set(['node:crypto', 'node:fs', 'node:os', 'node:path', 'node:url', '@getpaseo/plugin', '@getpaseo/plugin/server', '@getpaseo/plugin/client', '@getpaseo/plugin/client/ui',
  '@tanstack/react-query', 'react', 'react-native', 'zod', 'three', 'three/examples/jsm/controls/OrbitControls.js', 'three/examples/jsm/geometries/RoundedBoxGeometry.js', 'three/examples/jsm/utils/BufferGeometryUtils.js'])
const BANNED = new Set(['WebSocket', 'EventSource', 'XMLHttpRequest', 'sendBeacon', 'importScripts', 'eval', 'Function', 'require'])

function findReach(file, source) {
  if (file.endsWith('.html')) return (source.match(/[a-z]+:\/\/[^\s"'<>)]*/gi) || []).filter(url => !url.startsWith('http://www.w3.org/')).map(url => `address ${url}`)
  const found = [], report = what => found.push(what)
  const isRunner = file === RUNNER, isFetcher = file === FETCHER
  const checkModule = spec => {
    if (spec.startsWith('.')) {
      const to = path.posix.join(path.posix.dirname(file), spec)
      if (!FOLDERS.includes(to.split('/')[0])) report(`import from outside the source ${spec}`)
    } else if (spec === 'node:child_process') { if (!isRunner) report('child_process outside run.ts') }
    else if (!MODULES.has(spec)) report(`module ${spec}`)
  }
  const startsPrograms = isRunner || /\.\/run\.ts['"]/.test(source)
  const visit = node => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) checkModule(node.moduleSpecifier.text)
    if (ts.isImportDeclaration(node) && node.moduleSpecifier.text === 'node:child_process' && node.importClause?.getText() !== '{ execFile }') report('child_process other than execFile')
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) report('dynamic import')
    const name = ts.isIdentifier(node) ? node.text : ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : ''
    if (BANNED.has(name)) report(name)
    if (name === 'fetch' && !isFetcher) report('fetch outside update.ts')
    if (isFetcher && (ts.isStringLiteralLike(node) || ts.isTemplateHead(node)) && node.text.includes('://') && node.text !== ADDRESS) report(`address ${node.text}`)
    const isNamed = ts.isJsxAttribute(node) || ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)
    if (isNamed && node.name.getText() === 'csp') report('csp')
    if (isNamed && startsPrograms && node.name.getText() === 'shell') report('a shell')
    // A spread could carry a csp, which would let the page connect out
    if (ts.isJsxSpreadAttribute(node) && node.parent.parent.tagName.getText() === 'HtmlFrame') report('HtmlFrame spread')
    ts.forEachChild(node, visit)
  }
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : file.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.JS
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind))
  return found
}

const listSources = () => [...ENTRIES, ...FOLDERS.flatMap(folder => fs.readdirSync(path.join(ROOT, folder), { recursive: true })
  .map(file => `${folder}/${file.split(path.sep).join('/')}`).filter(file => /\.(ts|tsx|js|mjs)$/.test(file) && file !== BUILT))]
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8')

test('the shipped source reaches only what is listed', () => {
  const files = listSources()
  assert.ok(files.includes(RUNNER) && files.includes(FETCHER) && files.includes('game/main.js'))
  assert.deepEqual(files.flatMap(file => findReach(file, read(file)).map(what => `${file}: ${what}`)), [])
})

test('the scanner reports each way out it is shown', () => {
  const bad = [
    ['server/a.ts', "import { spawn } from 'node:child_process'", /child_process outside/],
    [RUNNER, "import { exec } from 'node:child_process'", /other than execFile/],
    [RUNNER, "run('gh', [], { shell: true }, done)", /a shell/],
    ['server/a.ts', 'fetch("https://example.com")', /fetch outside/],
    ['game/a.js', 'window["fetch"](x)', /fetch outside/],
    [FETCHER, 'read("https://example.com/x")', /address https:\/\/example/],
    ['server/a.ts', "import http from 'node:http'", /module node:http/],
    ['server/a.ts', "import https from 'https'", /module https/],
    ['server/a.ts', "import net from 'node:net'", /module node:net/],
    ['server/a.ts', "import dns from 'node:dns'", /module node:dns/],
    ['server/a.ts', "export * from 'left-pad'", /module left-pad/],
    ['server/a.ts', "import x from '../node_modules/x.js'", /outside the source/],
    ['game/a.js', 'new WebSocket(x)', /WebSocket/],
    ['game/a.js', 'new EventSource(x)', /EventSource/],
    ['game/a.js', 'new XMLHttpRequest()', /XMLHttpRequest/],
    ['game/a.js', 'navigator.sendBeacon(x)', /sendBeacon/],
    ['game/a.js', 'eval(x)', /eval/],
    ['game/a.js', 'new Function(x)', /Function/],
    ['game/a.js', "require('net')", /require/],
    ['game/a.js', 'import(x)', /dynamic import/],
    ['client/a.tsx', 'const a = <HtmlFrame csp={{}} />', /csp/],
    ['client/a.tsx', 'const a = <HtmlFrame {...more} />', /spread/],
    ['client/a.tsx', 'const a = { csp: {} }', /csp/],
    ['office.html', '<script src="https://example.com/a.js"></script>', /address/],
  ]
  for (const [file, source, expected] of bad) assert.match(findReach(file, source).join('; '), expected, source)
})

test('only a listed program is started', () => {
  assert.throws(() => run('curl', [], {}, () => {}), /does not run curl/)
  const paths = [...read(RUNNER).matchAll(/['"](\/[^'"]+)['"]/g)].map(m => path.posix.basename(m[1]))
  assert.ok(paths.every(name => PROGRAMS.includes(name)), paths.join())
})

test('the README lists the programs the office runs', () => {
  const line = read('README.md').split(/\r?\n/).find(l => /^\|\s*\*\*Runs\*\*/.test(l)) || ''
  assert.deepEqual([...line.matchAll(/`([^`]+)`/g)].map(m => m[1]).sort(), [...PROGRAMS].sort())
})
