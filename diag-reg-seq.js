'use strict';
// Reproduce battery reg sequence (391 -> toolcall -> vision) N times to test toolcall reproducibility.
const fs = require('fs');
const API = 'http://192.168.1.44:8081';
const N = parseInt(process.argv[2] || '3', 10);
const b391 = fs.readFileSync('D:/AIProjects/PS5LM/test-391.json', 'utf8');
const btool = fs.readFileSync('D:/AIProjects/PS5LM/test-toolcall.json', 'utf8');
const bvis = fs.readFileSync('D:/AIProjects/PS5LM/test-vision-request.json', 'utf8');
const post = async (body) => {
  const res = await fetch(`${API}/v1/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(180000) });
  return res.json();
};
(async () => {
  for (let i = 0; i < N; i++) {
    const r391 = await post(b391);
    const c391 = r391.choices?.[0]?.message?.content ? String(r391.choices[0].message.content).trim() : null;
    const rt = await post(btool);
    const tools = rt.choices?.[0]?.message?.tool_calls ? rt.choices[0].message.tool_calls.map((c) => c.function.name).join(',') : null;
    const tfinish = rt.choices?.[0]?.finish_reason;
    const tcontent = String(rt.choices?.[0]?.message?.content || '').slice(0, 50);
    console.log(`iter${i}: c391=${JSON.stringify(c391)} tools=${JSON.stringify(tools)} finish=${tfinish} content=${JSON.stringify(tcontent)}`);
  }
})();
