const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { InMemoryTransport } = require('@modelcontextprotocol/sdk/inMemory.js');
const studyServer = require('../services/mcp');

for (const [scope, expected] of Object.entries({
  materials: ['get_summary', 'list_sources', 'search_material'],
  progress: ['generate_flashcards', 'get_progress', 'get_results', 'weak_topics'],
  create: ['create_study_plan', 'generate_assessment']
})) {
  test('MCP restricts tool discovery and invocation to ' + scope, async t => {
    const server = studyServer('fixture', [scope]);
    const client = new Client({ name: 'test', version: '1' });
    const [left, right] = InMemoryTransport.createLinkedPair();
    await server.connect(left);
    await client.connect(right);
    t.after(() => client.close());
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name).sort(), expected);
    assert.ok(tools.every(tool => tool.annotations.readOnlyHint === (scope !== 'create')));
    const name = scope === 'progress' ? 'list_sources' : 'get_progress';
    assert.ok((await client.callTool({ name, arguments: {} })).isError);
    if (scope === 'create') {
      const args = { videoId: 'a'.repeat(24), count: 100 };
      assert.ok((await client.callTool({ name: 'generate_assessment', arguments: args })).isError);
    }
  });
}
