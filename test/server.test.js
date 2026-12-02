import test from 'node:test';
import assert from 'node:assert/strict';
import {LaundryApi} from '../src/api.js';
import {createApp} from '../src/server.js';
const token='01234567890123456789012345678901';
test('room status preserves missing status and checks school membership',async()=>{
  const calls=[];
  const api=new LaundryApi(async url=>{calls.push(url); return new Response(JSON.stringify(url.includes('school-rooms')?{rooms:[{id:'loc_1',name:'Hall'}]}:{data:[{id:'m1',machineType:{isWasher:true},status:{statusId:'IN_USE',remainingSeconds:400,receivedAt:'2026-01-01'}},{id:'m2',machineType:{isDryer:true}}]}),{status:200,headers:{'Content-Type':'application/json'}});});
  const data=await api.roomStatus('umass','loc_1');
  assert.equal(data.statistics.total,2); assert.equal(data.statistics.byStatus.UNKNOWN,1); assert.equal(data.machines[0].remainingSeconds,400); assert.equal(data.machines[1].statusId,null);
  await assert.rejects(api.roomStatus('umass','loc_other'),/not listed/); assert.equal(calls.length,2);
  await assert.rejects(api.listRooms('../bad'),/Invalid/);
});
test('HTTP authenticates, rejects unexpected origins and serves MCP tools',async()=>{
  const app=createApp(token); const server=app.listen(0,'127.0.0.1'); await new Promise(r=>server.once('listening',r));
  try {const url=`http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(url+'/mcp',{method:'POST'})).status,401);
    assert.equal((await fetch(url+'/mcp',{method:'POST',headers:{authorization:`Bearer ${token}`,origin:'https://evil.example'}})).status,403);
    const r=await fetch(url+'/mcp',{method:'POST',headers:{authorization:`Bearer ${token}`,accept:'application/json, text/event-stream','content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list',params:{}})});
    assert.equal(r.status,200); const body=await r.json(); assert.deepEqual(body.result.tools.map(x=>x.name),['list_schools','list_halls','get_room_status']);
  } finally {server.closeAllConnections();await new Promise(r=>server.close(r));}
});
