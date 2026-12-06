/**
 * MCP smoke: tools include bootstrap + health
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

async function main() {
  const transport = new StdioClientTransport({
    command: 'npm',
    args: ['run', 'mcp'],
    cwd: process.cwd(),
    stderr: 'pipe',
  });

  const client = new Client({ name: 'metaintent-smoke', version: '1.0.0' });
  await client.connect(transport);

  const tools = await client.listTools();
  const names = tools.tools.map((t) => t.name);
  console.log('tools:', names.join(', '));

  for (const name of [
    'metaintent_bootstrap',
    'metaintent_health',
    'metaintent_start',
    'metaintent_clarify',
    'metaintent_generate',
    'metaintent_execute',
    'metaintent_session',
  ]) {
    if (!names.includes(name)) throw new Error(`missing tool: ${name}`);
  }

  const health = await client.callTool({ name: 'metaintent_health', arguments: {} });
  console.log('health:', JSON.stringify(health).slice(0, 500));

  await client.close();
  console.log('smoke ok');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
