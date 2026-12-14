import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { extractOptionLetterFromText } from '../src/core/quiz-engine.js'

// 仅在隔离 VM 中暴露 DSH 工厂的内部函数，不改变插件导出或访问宿主。
const source = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')
function loadClient(mocks = {}, hooks = {}) {
  let client
  const react = {
    Component: class {},
    createElement: (type, props, ...children) => ({ type, props, children }),
    ...hooks,
  }
  const window = new EventTarget()
  window.__ModuleLoader__ = { load: ({ factory }) => { client = factory(() => react) } }
  runInNewContext(source.replace("return { inject: ['slots', 'locale'], apply }",
    'return { extractOptionLetter, copyText, ManualCopy, useDockSummary }'), { window, ...mocks })
  return { client, window }
}

test('DSH 客户端和服务端对全角、乱序和无标号选项取值一致', () => {
  const { client } = loadClient()
  for (const [text, expected] of [['d．甲', 'D'], ['F）乙', 'F'], [' C：丙', 'C'], ['E、丁', 'E'], ['无标号', 'B']]) {
    assert.equal(client.extractOptionLetter(text, 1), expected)
    assert.equal(extractOptionLetterFromText(text, 1), expected)
  }
})

test('剪贴板与旧复制命令均被拒绝时清理临时节点，预览可选中原文', async () => {
  let removed = false
  const deny = () => { throw new Error('denied') }
  const { client } = loadClient({
    navigator: { clipboard: { writeText: deny } },
    document: {
      createElement: () => ({ style: {}, select() {}, remove() { removed = true } }),
      body: { appendChild() {} }, execCommand: deny,
    },
  })
  const text = '指令\n<原文> & 选项'
  assert.equal(await client.copyText(text), false)
  assert.equal(removed, true)
  const box = client.ManualCopy({ text }).children.at(-1)
  assert.equal(box.type, 'textarea')
  assert.equal(box.props.readOnly, true)
  assert.equal(box.props.value, text)
  assert.equal(client.ManualCopy({ text: '' }), null)
})

test('Dock 与侧栏共享请求，写后更新丢弃晚到的旧结果，卸载移除监听', async () => {
  const requests = []
  const results = []
  const cleanups = []
  const { client, window } = loadClient({
    document: new EventTarget(),
    fetch: () => new Promise(resolve => requests.push(data => resolve({ json: () => ({ ok: true, data }) }))),
  }, {
    useState() {
      const values = []
      results.push(values)
      return [null, data => values.push(data)]
    },
    useEffect(effect) { cleanups.push(effect()) },
  })
  client.useDockSummary()
  client.useDockSummary()
  assert.equal(requests.length, 1)
  window.dispatchEvent(new Event('study-workbench:updated'))
  assert.equal(requests.length, 2)
  requests[1](2)
  requests[0](1)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(results, [[2], [2]])
  for (const cleanup of cleanups) cleanup()
  window.dispatchEvent(new Event('study-workbench:updated'))
  assert.equal(requests.length, 2)
})
