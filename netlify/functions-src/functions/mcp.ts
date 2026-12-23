import type { ApiHandler } from './types';
import { withDB } from './hof/withDB';
import { handleMessage } from './modules/mcp/protocol';
import { authorizeAdmin } from './modules/mcp/auth';
import { userTools } from './modules/mcp/userTools';
import config from './config';
import { error } from './utils/response';

const json = (body: unknown) => ({
  statusCode: 200,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

// Tells an MCP client where to sign in (RFC 9728)
const metadata = (resource: string) =>
  json({ resource, authorization_servers: [`https://${config.auth0.backend.DOMAIN}/`] });

const signIn = (resource: string) => {
  const response = error('Unauthorized', 401);
  return {
    ...response,
    headers: { ...response.headers, 'WWW-Authenticate': `Bearer resource_metadata="${resource}?metadata"` },
  };
};

const serve: ApiHandler = withDB(async (event, context) => {
  const resource = process.env.MCP_RESOURCE_URL!;
  const auth = await authorizeAdmin(event.headers.authorization, resource);
  if ('status' in auth) {
    return auth.status === 401 ? signIn(resource) : error('Admins only', 403);
  }

  let message;
  try {
    message = JSON.parse(event.body ?? '');
  } catch {
    return error('Invalid JSON', 400);
  }

  console.log('MCP request:', { adminId: auth.adminId, method: message?.method, tool: message?.params?.name });
  const response = await handleMessage(message, userTools);
  return response ? json(response) : { statusCode: 202, body: '' };
});

export const handler: ApiHandler = async (event, context) => {
  // the server's public URL, which is also its Auth0 API identifier. Unset means off
  const resource = process.env.MCP_RESOURCE_URL;
  if (!resource) {
    return error('Not found', 404);
  }
  if (event.httpMethod === 'GET' && event.queryStringParameters?.metadata !== undefined) {
    return metadata(resource);
  }
  if (!event.headers.authorization) {
    return signIn(resource);
  }
  if (event.httpMethod !== 'POST') {
    return error('Method not allowed', 405);
  }
  try {
    return await serve(event, context);
  } catch (err) {
    console.error('MCP request failed:', (err as Error).message);
    return error('Internal Server Error', 500);
  }
};
