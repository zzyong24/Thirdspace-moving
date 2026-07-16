// Minimal MCP stdio client: spawn server.mjs, list tools, verify handshake. No paid calls.
// Path to server.mjs is resolved relative to this file so it works from any checkout.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(HERE, 'server.mjs')],
});
const client = new Client({ name: 'smoke', version: '0.0.1' });
await client.connect(transport);
const tools = await client.listTools();
console.log('TOOLS:', tools.tools.map((t) => t.name).join(', '));
for (const t of tools.tools) console.log(' -', t.name, '::', t.description.slice(0, 60));
await client.close();
console.log('HANDSHAKE_OK');
process.exit(0);
