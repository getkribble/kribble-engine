import { beforeAll, expect, test } from 'vitest'
import { findColouredCode, getEditorGrammars, isLanguageLoaded, loadLanguages } from '../../src/highlight/highlight.ts'
import '../sample-blocks.ts'

const LANGUAGES = [
  'java', 'js', 'python', 'rust', 'sql', 'sh', 'yaml', 'json', 'toml', 'ini', 'dockerfile', 'xml', 'css', 'diff', 'markdown',
]

beforeAll(async () => {
  await loadLanguages(LANGUAGES)
})

/** Writes each piece as kind:text, with | between them. */
function show(language: string, source: string) {
  const pieces = findColouredCode(language, source)
  return pieces.map(({ from, to, class: name }) => `${name.replace('code-', '')}:${source.slice(from, to)}`).join('|')
}

test.each([
  [
    'markdown',
    '# A\n\n```square\n12\n```\n\n34',
    'key:A|number:12',
  ],
  [
    'java',
    'int a = 1.5f; // é\nfoo("x\\"y");',
    'keyword:int|number:1.5f|comment:// é|function:foo|string:"x\\"y"',
  ],
  [
    'java',
    '/* a\n\nb */ x.class',
    'comment:/* a|comment:b */',
  ],
  [
    'java',
    'package a.b;\nimport java.util.List;\npublic class A extends B { private final String c; @Override void d() { return null; } }',
    'keyword:package|keyword:import|keyword:public|keyword:class|keyword:extends|keyword:private|keyword:final|keyword:void|function:d|keyword:return|keyword:null',
  ],
  [
    'JS',
    '`a\n${b}` for (;;) {}',
    'string:`a|string:`|keyword:for',
  ],
  [
    'python',
    '"""a\nb"""\nNone # x',
    'string:"""a|string:b"""|keyword:None|comment:# x',
  ],
  [
    'rust',
    "fn a(b: &'static str)",
    'keyword:fn|function:a|keyword:str',
  ],
  [
    'sql',
    "Select 'it''s' -- x",
    "keyword:Select|string:'it''s'|comment:-- x",
  ],
  [
    'sh',
    'if [ $# = ${a#b} ]; then # x\ncurl --if 10; fi',
    'keyword:if|keyword:$#|keyword:then|comment:# x|function:curl|string:--if|number:10|keyword:fi',
  ],
  [
    'yaml',
    'a b: 1 # x\n"c": \'d\' # y\n- e: true\n- -2.5\n',
    'key:a b|number:1|comment:# x|string:"c"|string:\'d\'|comment:# y|key:e|keyword:true|number:-2.5',
  ],
  [
    'yaml',
    'url: http://x:80/#a\ntext: give 12 of # them',
    'key:url|string:http://x:80/#a|key:text|string:give 12 of|comment:# them',
  ],
  [
    'yaml',
    'a: |\n  b: 1\n\n  c\nd: 2',
    'key:a|keyword:||string:  b: 1|string:  c|key:d|number:2',
  ],
  [
    'json',
    '{"a": ["b", -1, null]}',
    'key:"a"|string:"b"|number:-1|keyword:null',
  ],
  [
    'toml',
    '# x\n[a.b]\nc = "d" # y\ne = [\n  "f",\n]\ng = 1',
    'comment:# x|key:a|key:b|key:c|string:"d"|comment:# y|key:e|string:"f"|key:g|number:1',
  ],
  [
    'ini',
    'a.b=jdbc:x://y:1\n; x\n[s]\nc = 2',
    'key:a.b|comment:; x|key:[s]|key:c',
  ],
  [
    'dockerfile',
    'FROM node:24\n# x\nRUN echo "a"',
    'keyword:FROM|comment:# x|keyword:RUN|string:"a"',
  ],
  [
    'xml',
    '<!-- a\nb --><c:d e="f">g</c:d>',
    'comment:<!-- a|comment:b -->|key:c:d|key:e|string:"f"|key:c:d',
  ],
  [
    'css',
    'a:hover { color: #fff; top: 1.5em } /* x */',
    'key:a:hover|key:color|number:#fff|key:top|number:1.5em|comment:/* x */',
  ],
  [
    'diff',
    '@@ -1 +1 @@\n+a\n-b\n c',
    'comment:@@ -1 +1 @@|added:+a|removed:-b',
  ],
])('%s %j', (language, source, expected) => {
  expect(show(language, source)).toBe(expected)
})

test.each(['text', '', 'nothing', 'constructor'])('%j is no language, so its code has no colours', async (language) => {
  expect(isLanguageLoaded(language)).toBe(true)
  await loadLanguages([language])
  expect(findColouredCode(language, 'if 1')).toEqual([])
})

test('code has no colours until its language is loaded', async () => {
  expect(isLanguageLoaded('Lua')).toBe(false)
  expect(findColouredCode('Lua', 'if 1')).toEqual([])
  await loadLanguages(['Lua'])
  expect(isLanguageLoaded('lua')).toBe(true)
  expect(findColouredCode('Lua', 'if 1')).toHaveLength(2)
})

test('the pieces are in order and on one line each, whatever people write', () => {
  const source = '- a: |\n  "b\\\n[1, {\'c\' # d\n<!-- <e f=\'g\n/* @h{i:#j} `k \'\'\' \"\"\" -- ::l'
  for (const language of LANGUAGES) {
    for (let length = 1; length <= source.length; length++) {
      let end = 0
      for (const { from, to } of findColouredCode(language, source.slice(0, length))) {
        expect(from).toBeGreaterThanOrEqual(end)
        expect(to).toBeGreaterThan(from)
        expect(source.slice(from, to)).not.toContain('\n')
        end = to
      }
      expect(end).toBeLessThanOrEqual(length)
    }
  }
})

test('editors get a grammar for a block, and one that finds the block in markdown', () => {
  const grammars = new Map(getEditorGrammars().map((grammar) => [grammar.scopeName, grammar]))
  expect(grammars.get('source.square')?.patterns).not.toHaveLength(0)
  expect(grammars.get('markdown.square')?.patterns[0]?.patterns).toEqual([{ include: 'source.square' }])
})
