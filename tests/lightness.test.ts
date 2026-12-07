import test from 'node:test'
import assert from 'node:assert/strict'
import { relevantMcpServers } from '../src/mcp/runtime'
import { resolveMcpSpawnSpec, type MCPServer } from '../src/mcp/client'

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

test('resolveMcpSpawnSpec: يحافظ على المسارات ذات المسافات لملفات exe على ويندوز ويستعمل shell لـ npx', () => {
  const nodeArg = 'C:\\Users\\tarek\\AppData\\Local\\Packages\\Claude Extensions\\index.js'
  const exeSpec = resolveMcpSpawnSpec('C:\\Program Files\\nodejs\\node.exe', [nodeArg], 'win32')
  assert.equal(exeSpec.shell, false)
  assert.equal(exeSpec.command, 'C:\\Program Files\\nodejs\\node.exe')
  assert.deepEqual(exeSpec.args, [nodeArg])

  const npxSpec = resolveMcpSpawnSpec('npx', ['-y', 'mcp-remote', 'https://mcp.canva.com/mcp'], 'win32')
  assert.equal(npxSpec.shell, true)
  assert.equal(npxSpec.command, 'npx')
})
