// 验证知识库 epoch 保护：
// 1) 旧页面（不带 epoch 或带过期 epoch）的 POST 必须被拒绝，真实记录不会被覆盖；
// 2) 显式 reset=1 会更换 epoch；之后旧 epoch 的整包 POST 仍被拒绝，不能把测试/过期记录写回。
const BASE = 'http://127.0.0.1:8799/api/records';
const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const get = async () => (await (await fetch(BASE)).json()).state;
function assert(c, msg) { if (!c) throw new Error('ASSERT: ' + msg); }

const s0 = await get();
const epoch0 = s0.epoch;
assert(typeof epoch0 === 'string' && epoch0.length > 8, 'server exposes epoch in GET');
console.log('initial epoch', epoch0, 'outputs', s0.outputs.length);

// 先用新 epoch 写入一条合法记录
const legit = { epoch: epoch0, lights: { 'm3-1': 3 }, projectTasks: {}, outputs: [{ id: 'out-epoch-legit', skillId: 'm3-1', type: '文章', title: 'epoch 合法记录', url: '', date: '2026-12-29', note: '' }], updatedAt: new Date().toISOString() };
let r = await post(BASE, legit);
assert(r.status === 200, 'legit epoch accepted');
let s1 = await get();
assert(s1.outputs.length === 1 && s1.lights['m3-1'] === 3, 'legit record persisted');

// 模拟旧页面：没有 epoch 的整包 POST 被 409 拒绝，且不能覆盖已有记录
const staleBody = { lights: { 'm1-1': 15 }, projectTasks: {}, outputs: [{ id: 'out-stale', skillId: 'm1-1', type: '视频', title: '过期测试产出', url: '', date: '2026-12-29', note: '' }], updatedAt: '2099-01-01T00:00:00.000Z' };
r = await post(BASE, staleBody);
assert(r.status === 409, 'missing epoch rejected with 409');
const rej1 = await r.json();
assert(rej1.error === 'epoch_required', 'error is epoch_required');
let s2 = await get();
assert(s2.outputs.length === 1 && s2.outputs[0].title === 'epoch 合法记录' && s2.lights['m3-1'] === 3, 'stale POST without epoch did not modify state');
console.log('stale POST without epoch -> 409, state unchanged');

// 模拟旧页面：携带过期 epoch 的整包 POST 也被 409 拒绝
r = await post(BASE, { ...staleBody, epoch: '00000000-0000-0000-0000-000000000000' });
assert(r.status === 409, 'wrong epoch rejected with 409');
const rej2 = await r.json();
assert(rej2.error === 'epoch_mismatch', 'error is epoch_mismatch');
let s3 = await get();
assert(s3.outputs.length === 1 && s3.outputs[0].title === 'epoch 合法记录', 'stale POST with wrong epoch did not modify state');
console.log('stale POST with old epoch -> 409, state unchanged');

// 显式 reset=1：清空并换 epoch
r = await post(BASE + '?reset=1', {});
assert(r.status === 200, 'reset accepted');
const resetResp = await r.json();
assert(resetResp.reset === true && resetResp.outputs === 0 && resetResp.epoch !== epoch0, 'reset rotates epoch and empties state');
let s4 = await get();
assert(s4.epoch !== epoch0 && s4.outputs.length === 0 && Object.keys(s4.lights).length === 0, 'server state empty after reset with new epoch');
console.log('reset=1 -> new epoch', s4.epoch, 'empty state');

// 重置后，旧 epoch 的整包 POST 仍不能把记录写回
r = await post(BASE, legit);
assert(r.status === 409, 'old epoch after reset rejected');
assert((await r.json()).error === 'epoch_mismatch', 'old epoch conflict error');
let s5 = await get();
assert(s5.outputs.length === 0 && s5.epoch === s4.epoch, 'old epoch cannot resurrect records after reset');
console.log('old epoch after reset -> 409, reset state stays empty');
console.log('ALL EPOCH TESTS PASSED');
