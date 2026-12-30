import mongoose, { Schema } from 'mongoose';

const districtSchema = new Schema({
  id: { type: String, required: true },
  name: { type: String, required: true },
  villages: { type: [String], default: [] }
}, { _id: false });

const locationSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true },
  districts: { type: [districtSchema], default: [] }
}, { collection: 'locations', versionKey: false });

export const Location = mongoose.models.Location
  || mongoose.model('Location', locationSchema);
