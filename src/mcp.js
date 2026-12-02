import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
export function createServer(api) {
  const server = new McpServer({name:'laundryconnect-mcp',version:'1.0.0'});
  const result = async fn => { try { return {content:[{type:'text',text:JSON.stringify(await fn(),null,2)}]}; } catch(e) { return {isError:true,content:[{type:'text',text:e instanceof Error ? e.message : 'Request failed.'}]}; } };
  const id = z.string().min(1).max(80).regex(/^[a-z0-9_-]+$/i);
  server.registerTool('list_schools',{description:'List known LaundryConnect schools, optionally filtered by name or ID.',inputSchema:{query:z.string().max(100).optional()}},({query})=>result(()=>api.listSchools(query)));
  server.registerTool('list_halls',{description:'List laundry rooms at a school. Use the ID from list_schools.',inputSchema:{school_id:id}},({school_id})=>result(()=>api.listRooms(school_id)));
  server.registerTool('get_room_status',{description:'Get upstream machine states and counts. Check each receivedAt timestamp for freshness.',inputSchema:{school_id:id,room_id:id}},({school_id,room_id})=>result(()=>api.roomStatus(school_id,room_id)));
  return server;
}
