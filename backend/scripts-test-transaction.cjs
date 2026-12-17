const mongoose = require('mongoose');
(async()=> {
 await mongoose.connect(process.env.TEST_MONGO_URI);
 const s=await mongoose.startSession();
 await s.withTransaction(async()=> {
   await Promise.all([
     mongoose.connection.collection('a').findOne({}, {session:s}),
     mongoose.connection.collection('b').findOne({}, {session:s})
   ]);
   await mongoose.connection.collection('tx').insertOne({_id:'a'}, {session:s});
 });
 await s.endSession(); await mongoose.disconnect(); console.log('ok');
})().catch(e=>{console.error(e);process.exit(1)})
