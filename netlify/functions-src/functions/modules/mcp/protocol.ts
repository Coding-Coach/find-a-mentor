// The stateless subset of MCP's Streamable HTTP transport that a tool server needs
export interface Tool {
  name: string;
  description: string;
  inputSchema: object;
  // hints a client uses to decide when to ask before calling
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
  run: (args: Record<string, unknown>) => Promise<unknown>;
}

interface Request {
  jsonrpc: '2.0';
  id?: string | number;
  method: string;
  params?: Record<string, any>;
}

const PROTOCOL_VERSION = '2025-06-18';

const reply = (id: Request['id'], result: unknown) => ({ jsonrpc: '2.0', id, result });
const fail = (id: Request['id'] | null, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });
const text = (value: string, isError = false) => ({ content: [{ type: 'text', text: value }], isError });

const callTool = async (tool: Tool, args: Record<string, unknown>) => {
  try {
    return text(JSON.stringify(await tool.run(args)));
  } catch (error) {
    console.error('MCP tool failed:', { tool: tool.name, error });
    return text((error as Error).message, true);
  }
};

// Returns null for notifications, which get no response
export const handleMessage = async (message: Request, tools: Tool[]) => {
  // batches were dropped from the protocol version this server speaks
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    return fail(null, -32600, 'Invalid request: send one message at a time');
  }
  const { id, method, params } = message;
  if (id === undefined) {
    return null;
  }
  switch (method) {
    case 'initialize':
      return reply(id, {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: 'codingcoach-admin', version: '1.0.0' },
      });
    case 'ping':
      return reply(id, {});
    case 'tools/list':
      return reply(id, { tools: tools.map(({ run, ...definition }) => definition) });
    case 'tools/call': {
      const tool = tools.find(({ name }) => name === params?.name);
      return tool ? reply(id, await callTool(tool, params?.arguments ?? {})) : fail(id, -32602, 'Unknown tool');
    }
    default:
      return fail(id, -32601, 'Method not found');
  }
};
