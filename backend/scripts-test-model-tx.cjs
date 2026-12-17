const mongoose = require('mongoose');
(async()=> {
 await mongoose.connect(process.env.TEST_MONGO_URI);
 const A=mongoose.model('TxA', new mongoose.Schema({v:String}));
 const s=await mongoose.startSession();
 await s.withTransaction(async()=> {
  await Promise.all([A.findOne({}).session(s), A.findOne({}).session(s)]);
  await A.create([{v:'a'}], {session:s});
 });
 await s.endSession(); await mongoose.disconnect(); console.log('ok');
})().catch(e=>{console.error(e);process.exit(1)})
