import { createServer } from 'node:http';
import { createHttpHandler } from './server.ts';

const apiUrl = process.env['ROCKETBI_API_URL'];
if (!apiUrl) {
  console.error('ROCKETBI_API_URL is required, e.g. http://localhost:8080');
  process.exit(1);
}
const webUrl = process.env['ROCKETBI_WEB_URL'] || apiUrl;
const port = Number(process.env['MCP_PORT'] || 3100);

createServer(createHttpHandler({ apiUrl, webUrl })).listen(port, () => {
  console.log(`RocketBI MCP listening on http://localhost:${port}/mcp (RocketBI API ${apiUrl})`);
});
