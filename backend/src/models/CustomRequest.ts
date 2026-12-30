import mongoose, { Schema } from 'mongoose';

const quoteOfferSchema = new Schema({
  id: { type: String, required: true },
  tailorId: { type: String, required: true },
  tailorName: { type: String, required: true },
  tailorVillage: { type: String, default: '' },
  tailorRating: { type: Number, default: 0 },
  tailorPhone: { type: String, default: '' },
  price: { type: Number, required: true, min: 1 },
  estDays: { type: Number, required: true, min: 1 },
  note: { type: String, default: '', maxlength: 1000 },
  createdAt: { type: String, required: true }
}, { _id: false });

const customRequestSchema = new Schema({
  id: { type: String, required: true, unique: true, index: true },
  customerId: { type: String, required: true, index: true },
  customerName: { type: String, required: true },
  customerVillage: { type: String, default: '' },
  customerDistrict: { type: String, default: '', index: true },
  customerState: { type: String, default: '' },
  requestTitle: { type: String, required: true, trim: true, maxlength: 120 },
  clothingCategory: { type: String, required: true, trim: true, maxlength: 100 },
  referenceImage: { type: String, default: '', maxlength: 2000 },
  specialInstructions: { type: String, default: '', maxlength: 2000 },
  requiredDate: { type: String, required: true },
  createdAt: { type: String, required: true },
  status: { type: String, enum: ['open', 'quote_accepted', 'closed'], default: 'open', index: true },
  acceptedQuoteId: { type: String, default: undefined },
  acceptedOrderId: { type: String, default: undefined },
  offers: { type: [quoteOfferSchema], default: [] }
}, { collection: 'customRequests', versionKey: false });

export const CustomRequest = mongoose.models.CustomRequest
  || mongoose.model('CustomRequest', customRequestSchema);
