// يشتغل في عملية منفصلة عن النافذة، عشان الواجهة ما تعلّق وقت تحديث الألعاب
const { app } = await import('../server/app.js');
const { seed } = await import('../server/seed.js');
const { schedule } = await import('../server/market.js');
const { scheduleRetro } = await import('../server/retro.js');
await seed();
const server = app.listen(0, '127.0.0.1', () => { process.parentPort.postMessage({ port: server.address().port }); schedule(); scheduleRetro(); });
