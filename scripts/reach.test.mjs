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
const RUNNER = 'server/run.ts', FETCHER = 'server/update.ts', GIT = 'server/git.ts'
const ADDRESS = 'https://raw.githubusercontent.com/Peter1466/ai-office/main/package.json'
const MODULES = new Set(['node:crypto', 'node:fs', 'node:os', 'node:path', 'node:url', '@getpaseo/plugin', '@getpaseo/plugin/server', '@getpaseo/plugin/client', '@getpaseo/plugin/client/ui',
  '@tanstack/react-query', 'react', 'react-native', 'zod', 'three', 'three/examples/jsm/controls/OrbitControls.js', 'three/examples/jsm/geometries/RoundedBoxGeometry.js', 'three/examples/jsm/utils/BufferGeometryUtils.js'])
const BANNED = new Set(['WebSocket', 'EventSource', 'XMLHttpRequest', 'sendBeacon', 'importScripts', 'eval', 'Function', 'require', 'TextureLoader', 'ImageLoader', 'FileLoader'])
const SCANNED = /\.(ts|tsx|js|mjs)$/
// What a page or an element loads from whatever these are set to
const LOADS = new Set(['src', 'uri', 'href', 'srcset', 'srcdoc'])
// Addresses the source may hold: links to pull requests, and the XML namespaces
const ALLOWED = ['https://github.com/', 'http://www.w3.org/']

const listAddresses = (file, text) => (text.match(/[a-z]*:\/\/[^\s"'<>)]*/gi) || [])
  .filter(url => !ALLOWED.some(start => url.startsWith(start)) && !(file === FETCHER && url === ADDRESS))

function findPageReach(file, source) {
  const found = listAddresses(file, source).map(url => `address ${url}`)
  for (const [, url] of source.matchAll(/(?:\b(?:src|href|srcset|action)\s*=\s*["']?|url\(\s*["']?)(\/\/[^\s"'<>)]*)/gi)) found.push(`address ${url}`)
  if (/@import/i.test(source)) found.push('@import')
  if (/<[a-z][^<>]*\son[a-z]+\s*=/i.test(source)) found.push('inline handler')
  for (const [, script] of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) found.push(...findReach(`${file}.js`, script))
  return found
}

// The name a text reaches a property by, as a.b or a['b']
const nameOf = node => ts.isIdentifier(node) ? node.text : ts.isPropertyAccessExpression(node) ? node.name.text
  : ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression) ? node.argumentExpression.text : ''

function findReach(file, source) {
  if (file.endsWith('.html')) return findPageReach(file, source)
  if (!SCANNED.test(file)) return ['unscanned file']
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
    const name = ts.isIdentifier(node) ? node.text : ts.isElementAccessExpression(node) ? nameOf(node) : ''
    if (BANNED.has(name)) report(name)
    if (name === 'fetch' && !isFetcher) report('fetch outside update.ts')
    const isText = ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)
    // A bare :// is what reading a command for its host looks for
    if (isText && node.text !== '://') for (const url of listAddresses(file, node.text)) report(`address ${url}`)
    if (isText && /^\s*\/\/[\w-]+\.[\w.-]+/.test(node.text)) report(`address ${node.text}`)
    // Its questions are checked there, one by one
    if (startsPrograms && !isRunner && file !== GIT && isText && node.text === 'git') report('git outside git.ts')
    if (isRunner && name === 'execFile' && !ts.isImportSpecifier(node.parent)) {
      const program = ts.isCallExpression(node.parent) && node.parent.expression === node ? node.parent.arguments[0]?.getText() : ''
      if (program !== 'program' && program !== 'ELSEWHERE[program]') report('execFile of a program that was not checked')
    }
    const set = ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment ? nameOf(node.left) : ''
    if (LOADS.has(set)) report(`sets ${set}`)
    if (startsPrograms && set === 'shell') report('a shell')
    if (ts.isCallExpression(node) && nameOf(node.expression) === 'setAttribute' && LOADS.has(node.arguments[0]?.text)) report(`sets ${node.arguments[0].text}`)
    const isNamed = ts.isJsxAttribute(node) || ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)
    if (isNamed && LOADS.has(node.name.getText())) report(`sets ${node.name.getText()}`)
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

// Every file, so one with an extension the scanner does not read is reported rather than passed over
const listSources = () => [...ENTRIES, ...FOLDERS.flatMap(folder => fs.readdirSync(path.join(ROOT, folder), { recursive: true, withFileTypes: true })
  .filter(entry => !entry.isDirectory() && !entry.name.startsWith('.'))
  .map(entry => path.relative(ROOT, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')).filter(file => file !== BUILT))]
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8')

test('the shipped source reaches only what is listed', () => {
  const files = listSources()
  assert.ok(files.includes(RUNNER) && files.includes(FETCHER) && files.includes(GIT) && files.includes('game/main.js'))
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
    ['office.html', '<img src="//example.com/a.png">', /address/],
    ['office.html', '<style>body { background: url(//example.com/a.png) }</style>', /address/],
    ['office.html', '<style>@import "a.css";</style>', /@import/],
    ['office.html', '<body onload="go()">', /inline handler/],
    ['office.html', '<script>new WebSocket(x)</script>', /WebSocket/],
    ['office.html', '<script>\nimport(x)\n</script>', /dynamic import/],
    ['client/a.tsx', 'const a = <Image source={{ uri: "https://example.com/a.png" }} />', /sets uri/],
    ['client/a.tsx', 'const a = <Image source={{ uri }} />', /sets uri/],
    ['client/a.tsx', 'const a = <img src={x} />', /sets src/],
    ['game/a.js', 'img.src = x', /sets src/],
    ['game/a.js', 'img["src"] = x', /sets src/],
    ['game/a.js', 'location.href = x', /sets href/],
    ['game/a.js', 'img.setAttribute("src", x)', /sets src/],
    ['game/a.js', 'new THREE.TextureLoader().load(x)', /TextureLoader/],
    ['game/a.js', 'load("//example.com/a.png")', /address/],
    ['game/a.js', 'load("https://example.com/a.png")', /address/],
    ['server/a.ts', 'const a = `see https://${host}/x`', /address/],
    ['server/a.ts', "import { run } from './run.ts'\nrun('git', ['push'], {}, done)", /git outside/],
    ['server/a.ts', "import { run as go } from './run.ts'\nconst program = `git`\ngo(program, [], {}, done)", /git outside/],
    [RUNNER, "execFile('curl', args, done)", /not checked/],
    [RUNNER, 'const go = execFile', /not checked/],
    [RUNNER, 'options.shell = true', /a shell/],
    [RUNNER, 'options["shell"] = true', /a shell/],
    ['server/a.cjs', "require('net')", /unscanned/],
    ['game/a.json', '{}', /unscanned/],
  ]
  for (const [file, source, expected] of bad) assert.match(findReach(file, source).join('; '), expected, source)
})

test('a link to a pull request and an XML namespace are not ways out', () => {
  for (const [file, source] of [['game/a.js', 'const a = `https://github.com/${owner}`'], ['game/a.js', 'el("http://www.w3.org/2000/svg")'], ['server/a.ts', "a.includes('://')"]])
    assert.deepEqual(findReach(file, source), [], source)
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
