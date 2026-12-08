import test from 'node:test'
import assert from 'node:assert/strict'
import { relevantMcpServers } from '../src/mcp/runtime'
import { isRemoteLoginServer, resolveMcpSpawnSpec, type MCPServer } from '../src/mcp/client'
import { looksToolish } from '../src/core/master'

test('relevantMcpServers: المحادثة العادية لا تشغّل سيرفرات MCP باردة، وطلب Gmail يشغّل google-workspace فقط', () => {
  const servers: MCPServer[] = [
    { name: 'google-workspace', command: 'workspace-mcp.exe', enabled: true },
    { name: 'kubernetes', command: 'node', enabled: true },
    { name: 'terraform', command: 'terraform-mcp-server.exe', enabled: true },
    { name: 'live-search', command: 'uvx', enabled: true },
    { name: 'canva', command: 'npx', enabled: true }
  ]

  assert.deepEqual(relevantMcpServers(servers, 'مرحبا شلونك اليوم'), [])
  assert.deepEqual(relevantMcpServers(servers, 'شوفلي آخر ايميل بـ Gmail'), ['google-workspace'])
  assert.deepEqual(relevantMcpServers(servers, 'ابحث بالانترنت عن الطقس', { fresh: true }), ['live-search'])
  assert.deepEqual(relevantMcpServers(servers, 'افتح تصاميم canva تبعي'), ['canva'])
})

test('resolveMcpSpawnSpec: يحافظ على المسارات ذات المسافات لملفات exe على ويندوز', () => {
  const nodeArg = 'C:\\Users\\tarek\\AppData\\Local\\Packages\\Claude Extensions\\index.js'
  const exeSpec = resolveMcpSpawnSpec('C:\\Program Files\\nodejs\\node.exe', [nodeArg], 'win32')
  assert.equal(exeSpec.shell, false)
  assert.equal(exeSpec.command, 'C:\\Program Files\\nodejs\\node.exe')
  assert.deepEqual(exeSpec.args, [nodeArg])
})

test('isRemoteLoginServer: يميّز بين OAuth البعيد والسيرفرات المحلية أو التوثيقية', () => {
  assert.equal(isRemoteLoginServer({ name: 'canva', command: 'npx', args: ['-y', 'mcp-remote', 'https://mcp.canva.com/mcp'] }), true)
  assert.equal(isRemoteLoginServer({ name: 'assemblyai', command: 'npx', args: ['-y', 'mcp-remote', 'https://mcp.assemblyai.com/docs'] }), false)
  assert.equal(isRemoteLoginServer({ name: 'nvidia-app', command: 'npx', args: ['-y', 'mcp-remote', 'http://127.0.0.1:13508/mcp'] }), false)
})

test('looksToolish: يفعّل الأدوات لطلبات النظام والخدمات ويبقى صامتاً للتحيات العادية', () => {
  assert.equal(looksToolish('شوفلي آخر ايميل بـ Gmail'), true)
  assert.equal(looksToolish('اعمل فحص للـ git status و GitHub repo'), true)
  assert.equal(looksToolish('افتح تصميمي على Canva أو Notion'), true)
  assert.equal(looksToolish('صباح الخير كيفك اليوم؟'), false)
})
