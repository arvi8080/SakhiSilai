import type { Express } from 'express';
import swaggerUi from 'swagger-ui-express';

type Schema = Record<string, unknown>;
type ErrorSpec = string | { description: string; schema?: Schema };

const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const arrayOf = (items: Schema): Schema => ({ type: 'array', items });
const envelope = (data?: Schema, message = false): Schema => ({
  type: 'object',
  required: data ? ['success', 'data'] : message ? ['success', 'message'] : ['success'],
  properties: {
    success: { type: 'boolean', example: true },
    ...(message ? { message: { type: 'string', example: 'Operation completed.' } } : {}),
    ...(data ? { data } : {})
  }
});
const listEnvelope = (item: Schema): Schema => ({
  type: 'object',
  required: ['success', 'count', 'data'],
  properties: {
    success: { type: 'boolean', example: true },
    count: { type: 'integer', example: 1 },
    data: arrayOf(item)
  }
});
const paginatedEnvelope = (item: Schema): Schema => ({
  type: 'object',
  required: ['success', 'data', 'pagination'],
  properties: {
    success: { type: 'boolean', example: true },
    data: arrayOf(item),
    pagination: {
      type: 'object',
      required: ['page', 'limit', 'total', 'pages'],
      properties: {
        page: { type: 'integer', example: 1 },
        limit: { type: 'integer', example: 20 },
        total: { type: 'integer', example: 1 },
        pages: { type: 'integer', example: 1 }
      }
    }
  }
});

interface EndpointOptions {
  description?: string;
  roles?: string;
  body?: string;
  params?: Schema[];
  query?: Schema[];
  headers?: Schema[];
  success?: number;
  successDescription?: string;
  successSchema?: Schema;
  successHeaders?: Record<string, Schema>;
  additionalSuccess?: Record<string, string>;
  errors?: Record<string, ErrorSpec>;
  cookieAuth?: boolean;
  firebaseAuth?: boolean;
}

function endpoint(summary: string, tag: string, options: EndpointOptions = {}): Schema {
  const errors: Record<string, ErrorSpec> = {
    ...(options.body ? { '400': 'Request body failed validation.' } : {}),
    ...(options.body ? { '413': 'JSON request body exceeds the 100 KB limit.' } : {}),
    ...(tag !== 'System' ? { '429': 'API rate limit exceeded.' } : {}),
    ...(options.params?.length ? { '400': 'A path parameter is invalid.' } : {}),
    ...(options.query?.length ? { '400': 'A query parameter failed validation.' } : {}),
    ...(options.roles ? {
      '401': 'Authentication is missing or invalid.',
      '403': `Authenticated caller does not have the required role: ${options.roles}.`
    } : {}),
    ...options.errors
  };
  const responses: Record<string, Schema> = {
    [String(options.success ?? 200)]: {
      description: options.successDescription || 'Request completed successfully.',
      ...(options.successHeaders ? { headers: options.successHeaders } : {}),
      content: {
        'application/json': {
          schema: options.successSchema || envelope(ref('JsonObject'), true)
        }
      }
    }
  };
  for (const [status, value] of Object.entries(errors)) {
    const spec = typeof value === 'string' ? { description: value } : value;
    responses[status] = {
      description: spec.description,
      content: {
        'application/json': {
          schema: spec.schema || ref(status === '400' ? 'ValidationError' : 'ErrorResponse')
        }
      }
    };
  }
  for (const [status, description] of Object.entries(options.additionalSuccess || {})) {
    responses[status] = {
      description,
      content: {
        'application/json': {
          schema: options.successSchema || envelope(ref('JsonObject'), true)
        }
      }
    };
  }
  responses['500'] = {
    description: 'Unexpected server error.',
    content: { 'application/json': { schema: ref('ErrorResponse') } }
  };

  const security = options.firebaseAuth
    ? [{ FirebaseIdToken: [] }]
    : options.cookieAuth
      ? [{ RefreshCookie: [] }]
      : options.roles
        ? [{ BearerAuth: [] }]
        : undefined;
  const roleDescription = options.roles
    ? `Requires a valid Bearer JWT. Allowed role(s): ${options.roles}.`
    : options.firebaseAuth
      ? 'Requires a Firebase ID token as a Bearer token.'
      : options.cookieAuth
        ? 'Requires the HttpOnly refreshToken cookie issued by a session-creating endpoint.'
        : undefined;
  return {
    tags: [tag],
    summary,
    ...(options.description || roleDescription
      ? { description: [options.description, roleDescription].filter(Boolean).join('\n\n') }
      : {}),
    ...(security ? { security } : {}),
    parameters: [...(options.params || []), ...(options.query || []), ...(options.headers || [])],
    ...(options.body
      ? {
          requestBody: {
            required: true,
            content: { 'application/json': { schema: ref(options.body) } }
          }
        }
      : {}),
    responses
  };
}

const pathId = (name: string, description: string): Schema => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567' }
});
const pageQuery: Schema[] = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1, example: 1 } },
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20, example: 20 } }
];
const orderStatuses = [
  'requested', 'assigned', 'accepted', 'fabric_received', 'cutting_started',
  'stitching', 'quality_check', 'ready', 'delivered', 'completed', 'cancelled'
];
const commonSchemas: Record<string, Schema> = {
  JsonObject: { type: 'object', additionalProperties: true },
  ErrorResponse: {
    type: 'object',
    required: ['success', 'message'],
    properties: {
      success: { type: 'boolean', enum: [false] },
      message: { type: 'string', example: 'The requested resource was not found.' },
      code: { type: 'string', example: 'NOT_FOUND' },
      details: { type: 'object', additionalProperties: true },
      requestId: { type: 'string' }
    },
    example: { success: false, message: 'The requested resource was not found.', code: 'NOT_FOUND' }
  },
  ValidationError: {
    type: 'object',
    required: ['success', 'message'],
    properties: {
      success: { type: 'boolean', enum: [false] },
      message: { type: 'string', example: 'Validation failed' },
      code: { type: 'string', example: 'VALIDATION_ERROR' },
      details: {
        type: 'object',
        properties: {
          formErrors: { type: 'array', items: { type: 'string' }, example: [] },
          fieldErrors: {
            type: 'object',
            additionalProperties: { type: 'array', items: { type: 'string' } },
            example: { email: ['Invalid email'] }
          },
          issues: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                field: { type: 'string', example: 'phone' },
                code: { type: 'string', example: 'invalid_format' },
                message: { type: 'string', example: 'Invalid phone number' }
              }
            }
          }
        }
      },
      requestId: { type: 'string' }
    },
    example: {
      success: false,
      message: 'Validation failed',
      code: 'VALIDATION_ERROR',
      details: { formErrors: [], fieldErrors: { email: ['Invalid email'] } }
    }
  },
  UserProfile: {
    type: 'object',
    required: ['id', 'name', 'phone', 'role', 'isActive', 'isBlocked'],
    properties: {
      id: { type: 'string', example: '0123456789abcdef01234567' },
      name: { type: 'string', example: 'Asha Example' },
      phone: { type: 'string', example: '+910000000000' },
      email: { type: 'string', format: 'email', example: 'asha@example.test' },
      village: { type: 'string', example: 'Example Village' },
      district: { type: 'string', example: 'Example District' },
      state: { type: 'string', example: 'Uttar Pradesh' },
      avatar: { type: 'string', example: '' },
      role: { type: 'string', enum: ['customer', 'sakhi', 'admin'] },
      isActive: { type: 'boolean' },
      isBlocked: { type: 'boolean' },
      language: { type: 'string', enum: ['hi', 'mr', 'en'] },
      lastLoginAt: { type: 'string', format: 'date-time' }
    }
  },
  AdminCustomer: {
    type: 'object',
    required: ['id', 'name', 'phone', 'isVerified', 'village', 'district', 'state', 'avatar', 'role', 'isBlocked', 'createdAt'],
    properties: {
      id: { type: 'string', example: '0123456789abcdef01234567' },
      name: { type: 'string', example: 'Asha Example' },
      email: { type: 'string', format: 'email', example: 'asha@example.test' },
      phone: { type: 'string', example: '+910000000000' },
      isVerified: { type: 'boolean', example: false },
      village: { type: 'string', example: 'Example Village' },
      district: { type: 'string', example: 'Example District' },
      state: { type: 'string', example: 'Uttar Pradesh' },
      avatar: { type: 'string', example: '' },
      role: { type: 'string', enum: ['customer'] },
      isBlocked: { type: 'boolean', example: false },
      createdAt: { type: 'string', format: 'date-time' }
    }
  },
  TailorProfile: {
    type: 'object',
    additionalProperties: true,
    properties: {
      id: { type: 'string', example: '0123456789abcdef01234567' },
      userId: { type: 'string', example: '0123456789abcdef01234568' },
      name: { type: 'string', example: 'Asha Example' },
      phone: { type: 'string', example: '' },
      village: { type: 'string', example: 'Example Village' },
      district: { type: 'string', example: 'Example District' },
      state: { type: 'string', example: 'Uttar Pradesh' },
      availability: { type: 'string', enum: ['available', 'limited', 'unavailable'] },
      rating: { type: 'number', example: 4.5 },
      reviewCount: { type: 'integer', example: 2 },
      isVerified: { type: 'boolean', example: true },
      applicationStatus: { type: 'string', enum: ['pending', 'approved', 'rejected'] }
    }
  },
  Service: {
    type: 'object',
    additionalProperties: true,
    properties: {
      _id: { type: 'string', example: '0123456789abcdef01234567' },
      name: {
        type: 'object',
        required: ['hi', 'en', 'mr'],
        properties: {
          hi: { type: 'string', example: 'ब्लाउज सिलाई' },
          en: { type: 'string', example: 'Blouse stitching' },
          mr: { type: 'string', example: 'ब्लाउज शिवणकाम' }
        }
      },
      category: { type: 'string', example: 'blouse' },
      priceMin: { type: 'number', example: 250 },
      priceMax: { type: 'number', example: 900 },
      description: { type: 'object', additionalProperties: { type: 'string' } },
      estimatedDays: { type: 'integer', example: 3 },
      isActive: { type: 'boolean', example: true }
    }
  },
  Order: {
    type: 'object',
    additionalProperties: true,
    properties: {
      _id: { type: 'string', example: '0123456789abcdef01234567' },
      orderNumber: { type: 'string', example: 'SK-2099-ABC1234567' },
      status: { type: 'string', enum: orderStatuses },
      paymentMethod: { type: 'string', enum: ['cod', 'upi', 'partial_advance'] },
      paymentStatus: {
        type: 'string',
        enum: ['cash_pending', 'online_pending', 'online_processing', 'advance_paid', 'fully_paid', 'cash_received']
      },
      totalAmount: { type: 'number', example: 600 },
      deliveryPincode: { type: 'string', pattern: '^\\d{6}$', example: '000000' },
      deadline: { type: 'string', format: 'date-time', example: '2099-01-01T00:00:00.000Z' },
      items: { type: 'array', items: ref('OrderItem') }
    }
  },
  OrderItem: {
    type: 'object',
    additionalProperties: true,
    properties: {
      quantity: { type: 'integer', minimum: 1, maximum: 100, example: 2 },
      designId: { type: 'string', example: 'design-example-1' },
      title: { type: 'string', example: 'Everyday blouse' },
      unitPrice: { type: 'number', example: 300 }
    }
  },
  OrderCreateItem: {
    type: 'object', additionalProperties: false, required: ['quantity'],
    properties: {
      quantity: { type: 'integer', minimum: 1, maximum: 100, example: 2 },
      designId: { type: 'string', minLength: 1, maxLength: 100, example: 'design-example-1' },
      title: { type: 'string', minLength: 1, maxLength: 100, example: 'Everyday blouse' }
    }
  },
  CustomRequest: {
    type: 'object',
    additionalProperties: true,
    properties: {
      id: { type: 'string', example: 'req_example_01' },
      customerId: { type: 'string', example: 'customer-example-1' },
      customerVillage: { type: 'string', example: 'Example Village' },
      requestTitle: { type: 'string', example: 'Custom blouse stitching' },
      clothingCategory: { type: 'string', example: 'Blouse' },
      referenceImage: { type: 'string', example: 'https://example.test/sample-design.jpg' },
      requiredDate: { type: 'string', example: '2099-01-01' },
      status: { type: 'string', example: 'open' },
      offers: arrayOf(ref('QuoteOffer'))
    }
  },
  QuoteOffer: {
    type: 'object',
    additionalProperties: true,
    properties: {
      id: { type: 'string', example: 'offer-example-1' },
      tailorId: { type: 'string', example: '0123456789abcdef01234568' },
      tailorName: { type: 'string', example: 'Asha Example' },
      price: { type: 'number', example: 850 },
      estDays: { type: 'integer', example: 5 },
      note: { type: 'string', example: 'Includes lining' }
    }
  },
  Design: {
    type: 'object',
    additionalProperties: true,
    properties: {
      id: { type: 'string', example: 'design-example-1' },
      tailorId: { type: 'string', example: '0123456789abcdef01234567' },
      tailorName: { type: 'string', example: 'Asha Example' },
      title: { type: 'string', example: 'Everyday blouse' },
      categoryId: { type: 'string', example: 'blouse' },
      categoryName: { type: 'string', example: 'Blouse' },
      image: { type: 'string', example: 'https://example.test/sample-design.jpg' },
      price: { type: 'number', example: 600 },
      estDays: { type: 'integer', example: 3 },
      isAvailable: { type: 'boolean', example: true }
    }
  },
  Review: {
    type: 'object',
    additionalProperties: true,
    properties: {
      id: { type: 'string', example: '0123456789abcdef01234567' },
      orderId: { type: 'string', example: '0123456789abcdef01234568' },
      customerId: { type: 'string', example: '0123456789abcdef01234569' },
      customerName: { type: 'string', example: 'Customer' },
      tailorId: { type: 'string', example: '0123456789abcdef01234560' },
      rating: { type: 'integer', minimum: 1, maximum: 5, example: 5 },
      comment: { type: 'string', example: 'Careful work and a great fit.' },
      date: { type: 'string', format: 'date', example: '2099-01-01' }
    }
  },
  Notification: {
    type: 'object',
    additionalProperties: true,
    properties: {
      id: { type: 'string', example: 'n_example_1' },
      targetRole: { type: 'string', enum: ['all', 'customer', 'tailor', 'admin'] },
      titleEn: { type: 'string', example: 'Service update' },
      titleHi: { type: 'string', example: 'सेवा अपडेट' },
      messageEn: { type: 'string', example: 'A new service is available.' },
      messageHi: { type: 'string', example: 'एक नई सेवा उपलब्ध है।' },
      timestamp: { type: 'string', format: 'date-time' },
      isRead: { type: 'boolean', example: false },
      type: { type: 'string', example: 'admin' }
    }
  },
  Payout: {
    type: 'object',
    additionalProperties: true,
    properties: {
      _id: { type: 'string', example: '0123456789abcdef01234567' },
      amount: { type: 'number', example: 1200 },
      status: { type: 'string', enum: ['pending', 'paid'] },
      reference: { type: 'string', example: 'PAYMENT-EXAMPLE-01' },
      paidAt: { type: 'string', format: 'date-time' }
    }
  },
  LocationState: {
    type: 'object',
    additionalProperties: true,
    properties: {
      id: { type: 'string', example: 'state-example' },
      name: { type: 'string', example: 'Uttar Pradesh' },
      districts: { type: 'array', items: { type: 'object', additionalProperties: true } }
    }
  }
};

const schemas: Record<string, Schema> = {
  ...commonSchemas,
  RegisterRequest: {
    type: 'object', additionalProperties: false,
    required: ['name', 'email', 'phone', 'password', 'village', 'district'],
    properties: {
      name: { type: 'string', minLength: 2, maxLength: 100, example: 'Asha Example' },
      email: { type: 'string', format: 'email', maxLength: 254, example: 'asha@example.test' },
      phone: { type: 'string', pattern: '^\\+?[0-9]{10,15}$', example: '+910000000000' },
      password: { type: 'string', format: 'password', minLength: 12, maxLength: 128, example: 'example-password-not-for-use' },
      village: { type: 'string', minLength: 1, maxLength: 100, example: 'Example Village' },
      district: { type: 'string', minLength: 1, maxLength: 100, example: 'Example District' },
      state: { type: 'string', minLength: 1, maxLength: 100, default: 'Uttar Pradesh', example: 'Uttar Pradesh' }
    },
    example: {
      name: 'Asha Example', email: 'asha@example.test', phone: '+910000000000',
      password: 'example-password-not-for-use', village: 'Example Village', district: 'Example District'
    }
  },
  PasswordLoginRequest: {
    type: 'object', additionalProperties: false, required: ['emailOrPhone', 'password'],
    properties: {
      emailOrPhone: { type: 'string', minLength: 3, maxLength: 254, example: 'asha@example.test' },
      password: { type: 'string', format: 'password', minLength: 12, maxLength: 128, example: 'example-password-not-for-use' }
    },
    example: { emailOrPhone: 'asha@example.test', password: 'example-password-not-for-use' }
  },
  AdminLoginRequest: {
    type: 'object', additionalProperties: false, required: ['identifier', 'password'],
    properties: {
      identifier: { type: 'string', minLength: 3, maxLength: 254, example: 'admin@example.test' },
      password: { type: 'string', format: 'password', minLength: 12, maxLength: 128, example: 'example-password-not-for-use' }
    },
    example: { identifier: 'admin@example.test', password: 'example-password-not-for-use' }
  },
  FirebaseSessionRequest: {
    type: 'object', additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 2, maxLength: 100, example: 'Asha Example' },
      role: { type: 'string', enum: ['customer', 'sakhi'], default: 'customer', example: 'customer' },
      village: { type: 'string', minLength: 1, maxLength: 100, example: 'Example Village' },
      district: { type: 'string', minLength: 1, maxLength: 100, example: 'Example District' },
      state: { type: 'string', minLength: 1, maxLength: 100, example: 'Uttar Pradesh' }
    },
    example: { name: 'Asha Example', role: 'customer' }
  },
  RequestOtp: {
    type: 'object', additionalProperties: false, required: ['phone'],
    properties: {
      phone: { type: 'string', pattern: '^\\+?[0-9]{10,15}$', example: '+910000000000' },
      purpose: { type: 'string', enum: ['login', 'verify'], default: 'login', example: 'login' }
    },
    example: { phone: '+910000000000', purpose: 'login' }
  },
  VerifyOtp: {
    type: 'object', additionalProperties: false, required: ['requestId', 'phone', 'code'],
    properties: {
      requestId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567' },
      phone: { type: 'string', pattern: '^\\+?[0-9]{10,15}$', example: '+910000000000' },
      code: { type: 'string', pattern: '^[0-9]{6}$', example: '000000' },
      role: { type: 'string', enum: ['customer', 'sakhi'], default: 'customer', example: 'customer' },
      name: { type: 'string', minLength: 2, maxLength: 100, example: 'Asha Example' },
      village: { type: 'string', minLength: 1, maxLength: 100, example: 'Example Village' },
      district: { type: 'string', minLength: 1, maxLength: 100, example: 'Example District' },
      state: { type: 'string', minLength: 1, maxLength: 100, example: 'Uttar Pradesh' }
    },
    example: {
      requestId: '0123456789abcdef01234567', phone: '+910000000000', code: '000000',
      role: 'customer', name: 'Asha Example'
    }
  },
  PasswordResetRequest: {
    type: 'object', additionalProperties: false, required: ['phone'],
    properties: { phone: { type: 'string', pattern: '^\\+?[0-9]{10,15}$', example: '+910000000000' } },
    example: { phone: '+910000000000' }
  },
  PasswordResetConfirm: {
    type: 'object', additionalProperties: false, required: ['requestId', 'phone', 'code', 'newPassword'],
    properties: {
      requestId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567' },
      phone: { type: 'string', pattern: '^\\+?[0-9]{10,15}$', example: '+910000000000' },
      code: { type: 'string', pattern: '^[0-9]{6}$', example: '000000' },
      newPassword: { type: 'string', format: 'password', minLength: 12, maxLength: 128, example: 'new-example-password-not-for-use' }
    },
    example: {
      requestId: '0123456789abcdef01234567', phone: '+910000000000',
      code: '000000', newPassword: 'new-example-password-not-for-use'
    }
  },
  PasswordChange: {
    type: 'object', additionalProperties: false, required: ['currentPassword', 'newPassword'],
    properties: {
      currentPassword: { type: 'string', format: 'password', minLength: 1, maxLength: 128, example: 'old-example-password' },
      newPassword: { type: 'string', format: 'password', minLength: 12, maxLength: 128, example: 'new-example-password-not-for-use' }
    },
    example: { currentPassword: 'old-example-password', newPassword: 'new-example-password-not-for-use' }
  },
  AvatarUpdate: {
    type: 'object', additionalProperties: false, required: ['avatar'],
    properties: {
      avatar: {
        type: 'string', maxLength: 80000,
        description: 'Empty string to clear. Otherwise a valid JPEG data URL no larger than 55 KB.',
        example: ''
      }
    },
    example: { avatar: '' }
  },
  UpdateMe: {
    type: 'object', additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 2, maxLength: 100, example: 'Asha Example' },
      language: { type: 'string', enum: ['hi', 'mr', 'en'], example: 'hi' }
    },
    example: { name: 'Asha Example', language: 'hi' }
  },
  TailorApplication: {
    type: 'object', additionalProperties: false, required: ['bio', 'experienceYears', 'startingPrice'],
    properties: {
      bio: { type: 'string', minLength: 1, maxLength: 2000, example: 'Experienced in everyday garment alterations.' },
      experienceYears: {
        oneOf: [{ type: 'integer', minimum: 0, maximum: 60 }, { type: 'string', pattern: '^\\d+$' }],
        example: 4
      },
      startingPrice: {
        oneOf: [{ type: 'number', minimum: 100, maximum: 100000 }, { type: 'string', pattern: '^\\d+(\\.\\d+)?$' }],
        example: 300
      },
      skills: { type: 'array', maxItems: 30, items: { type: 'string', minLength: 1, maxLength: 100 }, example: ['Blouse stitching'] }
    },
    example: { bio: 'Experienced in everyday garment alterations.', experienceYears: 4, startingPrice: 300, skills: ['Blouse stitching'] }
  },
  TailorProfileUpdate: {
    type: 'object', additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 2, maxLength: 100, example: 'Asha Example' },
      phone: { type: 'string', pattern: '^\\+?[0-9]{10,15}$', example: '+910000000000', description: 'May only be set to the existing verified phone number.' },
      village: { type: 'string', minLength: 1, maxLength: 100, example: 'Example Village' },
      district: { type: 'string', minLength: 1, maxLength: 100, example: 'Example District' },
      addressApprox: { type: 'string', maxLength: 200, example: 'Near Example Market' },
      bio: { type: 'string', maxLength: 2000, example: 'Experienced in garment alterations.' },
      experienceYears: {
        oneOf: [
          { type: 'integer', minimum: 0, maximum: 60 },
          { type: 'string', pattern: '^\\d+$' },
          { type: 'boolean', enum: [true] },
          { type: 'string', nullable: true, enum: [null] }
        ],
        example: 4
      },
      startingPrice: {
        oneOf: [{ type: 'number', minimum: 100, maximum: 100000 }, { type: 'string', pattern: '^\\d+(\\.\\d+)?$' }],
        example: 300
      },
      skills: { type: 'array', maxItems: 30, items: { type: 'string', minLength: 1, maxLength: 100 } },
      avatar: { type: 'string', maxLength: 80000, description: 'Empty or a JPEG base64 data URL.' }
    },
    example: { bio: 'Experienced in garment alterations.', experienceYears: 4, startingPrice: 300 }
  },
  GalleryImage: {
    type: 'object', additionalProperties: false, required: ['image'],
    properties: { image: { type: 'string', pattern: '^data:image/jpeg;base64,', maxLength: 80000, description: 'JPEG base64 data URL, at most 55 KB.' } },
    example: { image: 'data:image/jpeg;base64,AA==' }
  },
  CapacityUpdate: {
    type: 'object', required: ['maxActiveOrders'],
    properties: {
      maxActiveOrders: {
        oneOf: [{ type: 'integer', minimum: 1, maximum: 50 }, { type: 'string', pattern: '^\\d+$' }],
        example: 5
      }
    },
    example: { maxActiveOrders: 5 }
  },
  DesignCreate: {
    type: 'object', additionalProperties: false, required: ['title', 'image', 'price'],
    properties: {
      title: { type: 'string', minLength: 2, maxLength: 100, example: 'Everyday blouse' },
      categoryId: { type: 'string', minLength: 1, maxLength: 100, example: 'blouse' },
      categoryName: { type: 'string', minLength: 1, maxLength: 100, example: 'Blouse' },
      serviceId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567' },
      image: { type: 'string', maxLength: 80000, description: 'HTTPS image URL or JPEG base64 data URL no larger than 55 KB.', example: 'https://example.test/sample-design.jpg' },
      price: {
        oneOf: [
          { type: 'number', minimum: 0, exclusiveMinimum: true, maximum: 100000 },
          { type: 'string', pattern: '^\\d+(\\.\\d+)?$' }
        ],
        example: 600
      },
      estDays: {
        oneOf: [
          { type: 'integer', minimum: 1, maximum: 365 },
          { type: 'string', pattern: '^\\d+$' }
        ],
        default: 3,
        example: 3
      },
      description: { type: 'string', maxLength: 2000, example: 'Comfortable everyday design.' }
    },
    example: { title: 'Everyday blouse', image: 'https://example.test/sample-design.jpg', price: 600, estDays: 3 }
  },
  DesignServiceUpdate: {
    type: 'object', additionalProperties: false, required: ['serviceId'],
    properties: { serviceId: { type: 'string', nullable: true, pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567' } },
    example: { serviceId: '0123456789abcdef01234567' }
  },
  AvailabilityUpdate: {
    type: 'object', required: ['tailorId', 'availability'],
    properties: {
      tailorId: { type: 'string', example: '0123456789abcdef01234567' },
      availability: { type: 'string', enum: ['available', 'limited', 'unavailable'], example: 'available' }
    },
    example: { tailorId: '0123456789abcdef01234567', availability: 'available' }
  },
  SakhiProfileUpdate: {
    type: 'object',
    properties: {
      village: { type: 'string', minLength: 1, maxLength: 100, example: 'Example Village' },
      district: { type: 'string', minLength: 1, maxLength: 100, example: 'Example District' },
      state: { type: 'string', minLength: 1, maxLength: 100, example: 'Uttar Pradesh' },
      fullAddress: { type: 'string', minLength: 5, maxLength: 500, example: 'Example address, Example Village' },
      availability: { type: 'string', enum: ['available', 'limited', 'unavailable'], example: 'available' },
      skills: { type: 'array', maxItems: 30, items: { type: 'string', minLength: 1, maxLength: 100 }, example: ['Blouse stitching'] },
      capacityPerWeek: { type: 'integer', minimum: 0, maximum: 200, example: 5 }
    },
    description: 'Unknown properties are ignored by the route validator.',
    example: { availability: 'available', capacityPerWeek: 5, skills: ['Blouse stitching'] }
  },
  CreateOrder: {
    type: 'object', additionalProperties: false,
    required: ['sakhiId', 'deliveryPincode', 'items', 'measurements', 'fabricProvidedBy', 'deadline', 'deliveryAddress'],
    properties: {
      serviceId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567', description: 'Optional when every item has a designId.' },
      sakhiId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234568' },
      deliveryPincode: { type: 'string', pattern: '^\\d{6}$', example: '000000' },
      items: { type: 'array', minItems: 1, maxItems: 20, items: ref('OrderCreateItem') },
      measurements: { type: 'object', additionalProperties: true, example: { chest: 36, waist: 30 } },
      fabricProvidedBy: { type: 'string', enum: ['customer', 'sakhi'], example: 'customer' },
      referenceImages: { type: 'array', maxItems: 5, items: { type: 'string', format: 'uri', example: 'https://example.test/reference.jpg' } },
      deadline: { type: 'string', format: 'date-time', example: '2099-01-01T00:00:00.000Z' },
      deliveryAddress: { type: 'string', minLength: 5, maxLength: 500, example: 'Example address, Example Village' },
      notes: { type: 'string', maxLength: 2000, example: 'Please use matching thread.' }
    },
    example: {
      serviceId: '0123456789abcdef01234567', sakhiId: '0123456789abcdef01234568',
      deliveryPincode: '000000', items: [{ quantity: 2, title: 'Everyday blouse' }],
      measurements: { chest: 36, waist: 30 }, fabricProvidedBy: 'customer',
      referenceImages: ['https://example.test/reference.jpg'], deadline: '2099-01-01T00:00:00.000Z',
      deliveryAddress: 'Example address, Example Village', notes: 'Please use matching thread.'
    }
  },
  QuoteRequest: {
    type: 'object', additionalProperties: false, required: ['sakhiId', 'pincode', 'quantity'],
    anyOf: [{ required: ['serviceId'] }, { required: ['designId'] }],
    properties: {
      serviceId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567' },
      sakhiId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234568' },
      designId: { type: 'string', minLength: 1, maxLength: 100, example: 'design-example-1' },
      pincode: { type: 'string', pattern: '^\\d{6}$', example: '000000' },
      quantity: { type: 'integer', minimum: 1, maximum: 100, example: 2 }
    },
    example: { serviceId: '0123456789abcdef01234567', sakhiId: '0123456789abcdef01234568', pincode: '000000', quantity: 2 }
  },
  OrderNote: {
    type: 'object', properties: { note: { type: 'string', maxLength: 1000, example: 'Please confirm the requested change.' } },
    example: { note: 'Please confirm the requested change.' }
  },
  AssignOrder: {
    type: 'object', required: ['sakhiId'],
    properties: {
      sakhiId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234568' },
      note: { type: 'string', maxLength: 1000, example: 'Assigned after confirming availability.' }
    },
    example: { sakhiId: '0123456789abcdef01234568', note: 'Assigned after confirming availability.' }
  },
  OrderStatusUpdate: {
    type: 'object', additionalProperties: false, required: ['status'],
    properties: {
      status: { type: 'string', enum: orderStatuses, example: 'stitching' },
      note: { type: 'string', maxLength: 1000, example: 'Stitching has started.' }
    },
    example: { status: 'stitching', note: 'Stitching has started.' }
  },
  PaymentMethodUpdate: {
    type: 'object', additionalProperties: false, required: ['paymentMethod'],
    properties: { paymentMethod: { type: 'string', enum: ['cod'], example: 'cod' } },
    example: { paymentMethod: 'cod' }
  },
  CustomRequestCreate: {
    type: 'object', required: ['requestTitle', 'clothingCategory', 'requiredDate'],
    properties: {
      requestTitle: { type: 'string', minLength: 3, maxLength: 120, example: 'Custom blouse stitching' },
      clothingCategory: { type: 'string', maxLength: 100, example: 'Blouse' },
      referenceImage: { type: 'string', maxLength: 2000, example: 'https://example.test/sample-design.jpg' },
      specialInstructions: { type: 'string', example: 'Use a soft lining.' },
      requiredDate: { type: 'string', example: '2099-01-01' }
    },
    example: {
      requestTitle: 'Custom blouse stitching', clothingCategory: 'Blouse',
      referenceImage: 'https://example.test/sample-design.jpg',
      specialInstructions: 'Use a soft lining.', requiredDate: '2099-01-01'
    }
  },
  SubmitQuote: {
    type: 'object', required: ['price', 'estDays'],
    properties: {
      price: { oneOf: [{ type: 'number' }, { type: 'string' }], exclusiveMinimum: true, maximum: 100000, example: 850 },
      estDays: { oneOf: [{ type: 'integer' }, { type: 'string' }], minimum: 1, maximum: 365, example: 5 },
      note: { type: 'string', maxLength: 1000, example: 'Includes lining.' }
    },
    example: { price: 850, estDays: 5, note: 'Includes lining.' }
  },
  AcceptQuote: {
    type: 'object', required: ['offerId'], properties: { offerId: { type: 'string', example: 'offer-example-1' } },
    example: { offerId: 'offer-example-1' }
  },
  AddVillage: {
    type: 'object', required: ['stateId', 'districtId', 'villageName'],
    properties: {
      stateId: { type: 'string', maxLength: 100, example: 'state-example' },
      districtId: { type: 'string', maxLength: 100, example: 'district-example' },
      villageName: { type: 'string', minLength: 2, maxLength: 100, example: 'Example Village' }
    },
    example: { stateId: 'state-example', districtId: 'district-example', villageName: 'Example Village' }
  },
  ServiceCreate: {
    type: 'object', additionalProperties: false,
    required: ['name', 'category', 'priceMin', 'priceMax', 'estimatedDays'],
    properties: {
      name: {
        type: 'object', additionalProperties: false, required: ['hi', 'en', 'mr'],
        properties: {
          hi: { type: 'string', minLength: 1, maxLength: 100, example: 'ब्लाउज सिलाई' },
          en: { type: 'string', minLength: 1, maxLength: 100, example: 'Blouse stitching' },
          mr: { type: 'string', minLength: 1, maxLength: 100, example: 'ब्लाउज शिवणकाम' }
        }
      },
      category: { type: 'string', minLength: 1, maxLength: 100, example: 'blouse' },
      priceMin: { type: 'number', minimum: 1, maximum: 100000, example: 250 },
      priceMax: { type: 'number', minimum: 1, maximum: 100000, example: 900 },
      description: {
        type: 'object', additionalProperties: false,
        properties: { hi: { type: 'string' }, en: { type: 'string' }, mr: { type: 'string' } }
      },
      estimatedDays: { type: 'integer', minimum: 1, maximum: 365, example: 3 },
      isActive: { type: 'boolean' }
    },
    example: {
      name: { hi: 'ब्लाउज सिलाई', en: 'Blouse stitching', mr: 'ब्लाउज शिवणकाम' },
      category: 'blouse', priceMin: 250, priceMax: 900, estimatedDays: 3
    }
  },
  ServiceUpdate: {
    type: 'object', additionalProperties: false, minProperties: 1,
    properties: {
      name: {
        type: 'object', additionalProperties: false, required: ['hi', 'en', 'mr'],
        properties: {
          hi: { type: 'string', minLength: 1, maxLength: 100 },
          en: { type: 'string', minLength: 1, maxLength: 100 },
          mr: { type: 'string', minLength: 1, maxLength: 100 }
        }
      },
      category: { type: 'string', minLength: 1, maxLength: 100 },
      priceMin: { type: 'number', minimum: 1, maximum: 100000 },
      priceMax: { type: 'number', minimum: 1, maximum: 100000 },
      description: {
        type: 'object', additionalProperties: false,
        properties: { hi: { type: 'string' }, en: { type: 'string' }, mr: { type: 'string' } }
      },
      estimatedDays: { type: 'integer', minimum: 1, maximum: 365 },
      isActive: { type: 'boolean' }
    },
    example: { priceMin: 300, priceMax: 950 }
  },
  CommissionUpdate: {
    type: 'object', required: ['percent'], properties: { percent: { type: 'number', minimum: 0, maximum: 100, example: 0 } },
    example: { percent: 0 }
  },
  SakhiPriceUpdate: {
    type: 'object', additionalProperties: false, required: ['prices'],
    properties: {
      prices: {
        type: 'array', minItems: 1, maxItems: 100,
        items: {
          type: 'object', additionalProperties: false, required: ['serviceId', 'price'],
          properties: {
            serviceId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567' },
            price: { type: 'number', minimum: 1, maximum: 100000, example: 400 },
            isActive: { type: 'boolean', default: true, example: true },
            estimatedDays: { type: 'integer', minimum: 1, maximum: 365, example: 4 }
          }
        }
      }
    },
    example: { prices: [{ serviceId: '0123456789abcdef01234567', price: 400, isActive: true, estimatedDays: 4 }] }
  },
  SakhiServiceArea: {
    type: 'object', additionalProperties: false, required: ['servicePincodes'],
    properties: {
      servicePincodes: { type: 'array', maxItems: 100, items: { type: 'string', pattern: '^\\d{6}$' }, example: ['000000'] },
      areaLabel: { type: 'string', maxLength: 200, example: 'Example Village and nearby areas' }
    },
    example: { servicePincodes: ['000000'], areaLabel: 'Example Village and nearby areas' }
  },
  SakhiApproval: {
    type: 'object', required: ['isApproved'], properties: { isApproved: { type: 'boolean', example: true } },
    example: { isApproved: true }
  },
  SakhiBlock: {
    type: 'object', required: ['isBlocked'], properties: { isBlocked: { type: 'boolean', example: false } },
    example: { isBlocked: false }
  },
  NotificationCreate: {
    type: 'object', required: ['titleEn', 'messageEn', 'targetRole'],
    properties: {
      titleEn: { type: 'string', minLength: 1, maxLength: 160, example: 'Service update' },
      titleHi: { type: 'string', example: 'सेवा अपडेट' },
      messageEn: { type: 'string', maxLength: 2000, example: 'A new service is available.' },
      messageHi: { type: 'string', example: 'एक नई सेवा उपलब्ध है।' },
      targetRole: { type: 'string', enum: ['all', 'customer', 'tailor', 'admin'], example: 'all' },
      recipientId: { type: 'string', example: 'customer-example-1' },
      type: { type: 'string', example: 'admin' }
    },
    example: { titleEn: 'Service update', messageEn: 'A new service is available.', targetRole: 'all' }
  },
  BroadcastCreate: {
    type: 'object', required: ['titleEn', 'messageEn', 'targetRole'],
    properties: {
      titleEn: { type: 'string', minLength: 1, maxLength: 160, example: 'Service update' },
      titleHi: { type: 'string', example: 'सेवा अपडेट' },
      messageEn: { type: 'string', maxLength: 2000, example: 'A new service is available.' },
      messageHi: { type: 'string', example: 'एक नई सेवा उपलब्ध है।' },
      targetRole: { type: 'string', enum: ['all', 'customer', 'tailor'], example: 'customer' }
    },
    example: { titleEn: 'Service update', messageEn: 'A new service is available.', targetRole: 'customer' }
  },
  BlockCustomer: {
    type: 'object', additionalProperties: false, required: ['isBlocked'],
    properties: { isBlocked: { type: 'boolean', example: true } },
    example: { isBlocked: true }
  },
  ResolveComplaint: {
    type: 'object',
    properties: {
      status: { type: 'string', enum: ['investigating', 'resolved'], example: 'resolved', description: 'Any other or omitted value is treated as resolved by the handler.' },
      resolutionNote: { type: 'string', example: 'Reviewed and resolved by support.' }
    },
    example: { status: 'resolved', resolutionNote: 'Reviewed and resolved by support.' }
  },
  VerifyTailor: {
    type: 'object', required: ['isVerified'],
    properties: { isVerified: { type: 'boolean', example: true } },
    example: { isVerified: true }
  },
  PaymentOrderCreate: {
    type: 'object', required: ['orderId', 'paymentMethod'],
    properties: {
      orderId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567' },
      paymentMethod: { type: 'string', enum: ['upi', 'partial_advance'], example: 'upi' }
    },
    example: { orderId: '0123456789abcdef01234567', paymentMethod: 'upi' }
  },
  PaymentVerify: {
    type: 'object', required: ['razorpayOrderId', 'razorpayPaymentId', 'razorpaySignature'],
    properties: {
      razorpayOrderId: { type: 'string', example: 'order_example' },
      razorpayPaymentId: { type: 'string', example: 'pay_example' },
      razorpaySignature: { type: 'string', example: 'fake-signature-value' }
    },
    example: { razorpayOrderId: 'order_example', razorpayPaymentId: 'pay_example', razorpaySignature: 'fake-signature-value' }
  },
  RazorpayWebhook: {
    type: 'object', additionalProperties: true,
    properties: {
      event: { type: 'string', example: 'payment.captured' },
      payload: {
        type: 'object',
        properties: {
          payment: {
            type: 'object',
            properties: {
              entity: {
                type: 'object',
                properties: {
                  id: { type: 'string', example: 'pay_example' },
                  order_id: { type: 'string', example: 'order_example' },
                  amount: { type: 'integer', example: 60000 },
                  currency: { type: 'string', example: 'INR' },
                  status: { type: 'string', example: 'captured' }
                }
              }
            }
          }
        }
      }
    },
    example: { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_example', order_id: 'order_example', amount: 60000, currency: 'INR', status: 'captured' } } } }
  },
  ReviewCreate: {
    type: 'object', additionalProperties: false, required: ['orderId', 'rating', 'comment'],
    properties: {
      orderId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567' },
      rating: { type: 'integer', minimum: 1, maximum: 5, example: 5 },
      comment: { type: 'string', minLength: 1, maxLength: 2000, example: 'Careful work and a great fit.' }
    },
    example: { orderId: '0123456789abcdef01234567', rating: 5, comment: 'Careful work and a great fit.' }
  },
  PayoutCreate: {
    type: 'object', required: ['sakhiId'],
    properties: { sakhiId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567' } },
    example: { sakhiId: '0123456789abcdef01234567' }
  },
  PayoutPaid: {
    type: 'object', required: ['reference'],
    properties: { reference: { type: 'string', minLength: 1, maxLength: 200, example: 'PAYMENT-EXAMPLE-01' } },
    example: { reference: 'PAYMENT-EXAMPLE-01' }
  },
  WaitlistRequest: {
    type: 'object', additionalProperties: false, required: ['name', 'whatsapp', 'pincode'],
    properties: {
      name: { type: 'string', minLength: 2, maxLength: 100, example: 'Asha Example' },
      whatsapp: { type: 'string', pattern: '^\\+?[0-9]{10,15}$', example: '+910000000000' },
      pincode: { type: 'string', pattern: '^\\d{6}$', example: '000000' },
      serviceId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567' }
    },
    example: { name: 'Asha Example', whatsapp: '+910000000000', pincode: '000000' }
  }
};

const params = (name: string, description: string): Schema[] => [pathId(name, description)];
const servicePaths = (prefix: string): Record<string, Schema> => ({
  [`${prefix}/{id}/sakhis`]: {
    get: endpoint('Find available Sakhis for a service and pincode', 'Service catalog', {
      params: params('id', 'MongoDB service ObjectId.'),
      query: [{ name: 'pincode', in: 'query', required: true, schema: { type: 'string', pattern: '^\\d{6}$', example: '000000' } }],
      successSchema: envelope(arrayOf({
        type: 'object',
        properties: {
          sakhiId: { type: 'string', example: '0123456789abcdef01234568' },
          name: { type: 'string', example: 'Asha' },
          village: { type: 'string', example: 'Example Village' },
          rating: { type: 'number', example: 4.5 },
          ratingCount: { type: 'integer', example: 2 },
          completedOrders: { type: 'integer', example: 8 },
          price: { type: 'number', example: 400 },
          estimatedDays: { type: 'integer', example: 3 }
        }
      })),
      errors: { '404': 'Active service was not found.', '429': 'Public discovery rate limit exceeded.' }
    })
  },
  [prefix]: {
    get: endpoint('List active services', 'Service catalog', {
      query: pageQuery,
      successSchema: paginatedEnvelope(ref('Service'))
    }),
    post: endpoint('Create a service', 'Service catalog', {
      roles: 'Admin', body: 'ServiceCreate', success: 201,
      successSchema: envelope(ref('Service')),
      errors: { '400': 'Service validation failed, including an inverted price range.' }
    })
  },
  [`${prefix}/all`]: {
    get: endpoint('List all services, including inactive entries', 'Service catalog', {
      roles: 'Admin', successSchema: envelope(arrayOf(ref('Service')))
    })
  },
  [`${prefix}/{id}`]: {
    patch: endpoint('Update service fields', 'Service catalog', {
      roles: 'Admin', params: params('id', 'MongoDB service ObjectId.'), body: 'ServiceUpdate',
      successSchema: envelope(ref('Service')),
      errors: {
        '400': 'Service validation or price-band validation failed.',
        '404': 'Service was not found.',
        '409': 'Active Sakhi rates are outside the updated price band.'
      }
    }),
    delete: endpoint('Deactivate a service', 'Service catalog', {
      roles: 'Admin', params: params('id', 'MongoDB service ObjectId.'),
      successSchema: envelope(ref('Service')),
      errors: { '404': 'Service was not found.' }
    })
  },
  [`${prefix}/commission`]: {
    put: endpoint('Save platform commission configuration', 'Service catalog', {
      roles: 'Admin', body: 'CommissionUpdate',
      successSchema: envelope({ type: 'object', properties: { percent: { type: 'number', example: 0 } } }),
      errors: { '400': 'Input is invalid; only a 0% platform commission is accepted.' }
    })
  }
});

function createSwaggerSpec(includeDebugProxy: boolean) {
  const paths: Record<string, Schema> = {
    '/': {
      get: endpoint('Get service information', 'System', {
        successSchema: {
          type: 'object', required: ['success', 'service', 'tagline', 'healthCheck'],
          properties: {
            success: { type: 'boolean', example: true },
            service: { type: 'string', example: 'SakhiSilai' },
            tagline: { type: 'string', example: 'Ghar Se Hunar, Apni Kamai.' },
            healthCheck: { type: 'string', example: '/health' }
          }
        }
      })
    },
    '/health': {
      get: endpoint('Check API and MongoDB health', 'System', {
        successSchema: {
          type: 'object',
          required: ['success', 'status', 'database', 'db', 'timestamp'],
          properties: {
            success: { type: 'boolean', example: true },
            status: { type: 'string', example: 'ok' },
            database: { type: 'string', example: 'MongoDB' },
            db: { type: 'boolean', example: true },
            timestamp: { type: 'string', format: 'date-time', example: '2099-01-01T00:00:00.000Z' }
          }
        },
        errors: { '503': { description: 'Database unavailable.', schema: ref('ErrorResponse') } }
      })
    },
    '/api/v1/auth/register': {
      post: endpoint('Register a customer account', 'Authentication', {
        body: 'RegisterRequest', success: 201, successDescription: 'Customer created; access JWT returned and refreshToken set as HttpOnly cookie.',
        successHeaders: {
          'Set-Cookie': { description: 'HttpOnly refreshToken cookie; Secure and SameSite=None in production.', schema: { type: 'string' } }
        },
        successSchema: {
          type: 'object', required: ['success', 'accessToken', 'data'],
          properties: { success: { type: 'boolean' }, accessToken: { type: 'string', description: 'Short-lived JWT; never use a real token as an example.' }, data: ref('UserProfile') }
        },
        errors: { '409': 'Email or phone is already registered.' }
      })
    },
    '/api/v1/auth/login': {
      post: endpoint('Sign in with email or phone and password', 'Authentication', {
        body: 'PasswordLoginRequest',
        successDescription: 'Session created; access JWT returned and refreshToken set as HttpOnly cookie.',
        successHeaders: {
          'Set-Cookie': { description: 'HttpOnly refreshToken cookie; Secure and SameSite=None in production.', schema: { type: 'string' } }
        },
        successSchema: {
          type: 'object', required: ['success', 'accessToken', 'data'],
          properties: { success: { type: 'boolean' }, accessToken: { type: 'string' }, data: ref('UserProfile') }
        },
        errors: { '401': 'Credentials are invalid.', '403': 'Account is unavailable.', '429': 'Login temporarily locked or rate limited.' }
      })
    },
    '/api/v1/auth/firebase/session': {
      post: endpoint('Create or sign in to a session using Firebase phone authentication', 'Authentication', {
        firebaseAuth: true, body: 'FirebaseSessionRequest', errors: {
          '400': 'Sakhi registration is missing required location.',
          '401': 'Firebase token or verified Indian phone is invalid.',
          '403': 'Account is unavailable.',
          '409': 'Registration details conflict with existing accounts.',
          '503': 'Firebase phone authentication is unavailable.'
        },
        successHeaders: {
          'Set-Cookie': { description: 'HttpOnly refreshToken cookie; Secure and SameSite=None in production.', schema: { type: 'string' } }
        },
        successSchema: {
          type: 'object', required: ['success', 'accessToken', 'data'],
          properties: { success: { type: 'boolean' }, accessToken: { type: 'string' }, data: ref('UserProfile') }
        }
      })
    },
    '/api/v1/auth/request-otp': {
      post: endpoint('Request an OTP for login or phone verification', 'Authentication', {
        body: 'RequestOtp', success: 202,
        successSchema: {
          type: 'object', required: ['success', 'message', 'requestId', 'expiresAt'],
          properties: {
            success: { type: 'boolean' }, message: { type: 'string' },
            requestId: { type: 'string', example: '0123456789abcdef01234567' },
            expiresAt: { type: 'string', format: 'date-time' },
            devCode: { type: 'string', description: 'Returned only in local development when console OTP delivery is used.' }
          }
        },
        errors: { '429': 'OTP request limit exceeded.', '503': 'Backend SMS OTP delivery is unavailable.' }
      })
    },
    '/api/v1/auth/verify-otp': {
      post: endpoint('Verify an OTP and create a session', 'Authentication', {
        body: 'VerifyOtp',
        description: 'A new Sakhi account must also provide village, district, and state.',
        successDescription: 'Access JWT returned and refreshToken set as HttpOnly cookie.',
        successHeaders: {
          'Set-Cookie': { description: 'HttpOnly refreshToken cookie; Secure and SameSite=None in production.', schema: { type: 'string' } }
        },
        successSchema: {
          type: 'object', required: ['success', 'accessToken', 'data'],
          properties: { success: { type: 'boolean' }, accessToken: { type: 'string' }, data: ref('UserProfile') }
        },
        errors: { '400': 'OTP is invalid/expired or new account name is missing.', '403': 'Account unavailable or requested role does not match.', '429': 'OTP verification limit exceeded.' }
      })
    },
    '/api/v1/auth/password-reset/request': {
      post: endpoint('Request a password reset OTP', 'Authentication', {
        body: 'PasswordResetRequest', success: 202,
        description: 'Uses a generic response to avoid disclosing whether a phone number belongs to an account.',
        successSchema: {
          type: 'object', required: ['success', 'message', 'requestId', 'expiresAt'],
          properties: { success: { type: 'boolean' }, message: { type: 'string' }, requestId: { type: 'string' }, expiresAt: { type: 'string', format: 'date-time' }, devCode: { type: 'string', description: 'Development-only.' } }
        },
        errors: { '429': 'Recovery request rate limit exceeded.', '503': 'SMS recovery is unavailable.' }
      })
    },
    '/api/v1/auth/password-reset/confirm': {
      post: endpoint('Reset a password using the received OTP', 'Authentication', {
        body: 'PasswordResetConfirm', successSchema: envelope(undefined, true),
        errors: { '400': 'OTP is invalid or expired.', '429': 'Recovery attempt limit exceeded.' }
      })
    },
    '/api/v1/auth/password/change': {
      post: endpoint('Change the authenticated account password', 'Authentication', {
        roles: 'Customer, Sakhi, or Admin', body: 'PasswordChange',
        successHeaders: {
          'Set-Cookie': { description: 'Replacement HttpOnly refreshToken cookie; Secure and SameSite=None in production.', schema: { type: 'string' } }
        },
        successSchema: {
          type: 'object', required: ['success', 'message', 'accessToken'],
          properties: { success: { type: 'boolean' }, message: { type: 'string' }, accessToken: { type: 'string' } }
        },
        errors: { '400': 'Current password is incorrect or password change is unavailable.', '409': 'Session changed; sign in again.', '429': 'Password change rate limit exceeded.' }
      })
    },
    '/api/v1/auth/admin/login': {
      post: endpoint('Sign in as an administrator', 'Authentication', {
        body: 'AdminLoginRequest',
        successDescription: 'Admin session created; access JWT returned and refreshToken set as HttpOnly cookie.',
        successHeaders: {
          'Set-Cookie': { description: 'HttpOnly refreshToken cookie; Secure and SameSite=None in production.', schema: { type: 'string' } }
        },
        successSchema: {
          type: 'object', required: ['success', 'accessToken', 'data'],
          properties: { success: { type: 'boolean' }, accessToken: { type: 'string' }, data: ref('UserProfile') }
        },
        errors: { '401': 'Credentials are invalid.', '429': 'Account temporarily locked or rate limited.' }
      })
    },
    '/api/v1/auth/refresh': {
      post: endpoint('Rotate the refresh session and issue a new access JWT', 'Authentication', {
        cookieAuth: true, successSchema: {
          type: 'object', required: ['success', 'accessToken'],
          properties: { success: { type: 'boolean' }, accessToken: { type: 'string' } }
        },
        successHeaders: {
          'Set-Cookie': { description: 'Replacement HttpOnly refreshToken cookie.', schema: { type: 'string' } }
        },
        description: 'Refresh token is stored in the HttpOnly refreshToken cookie (Secure and SameSite=None in production). Rotation replaces the cookie.',
        errors: { '401': 'Refresh cookie is missing, expired, revoked, or invalid.' }
      })
    },
    '/api/v1/auth/logout': {
      post: endpoint('Revoke the current refresh session and clear its cookie', 'Authentication', {
        description: 'No authentication is required; if the refreshToken cookie is present it is revoked.',
        params: [{ name: 'refreshToken', in: 'cookie', required: false, description: 'Optional HttpOnly refresh token cookie.', schema: { type: 'string' } }],
        successHeaders: {
          'Set-Cookie': { description: 'Clears the refreshToken cookie.', schema: { type: 'string' } }
        },
        successSchema: envelope(undefined, true),
        errors: {}
      })
    },
    '/api/v1/auth/logout-everywhere': {
      post: endpoint('Revoke all sessions for the authenticated account', 'Authentication', {
        roles: 'Customer, Sakhi, or Admin', successSchema: envelope(undefined, true)
      })
    },
    '/api/v1/auth/logout-all': {
      post: endpoint('Revoke all sessions (legacy alias)', 'Authentication', {
        roles: 'Customer, Sakhi, or Admin', successSchema: envelope(undefined, true)
      })
    },
    '/api/v1/auth/me': {
      get: endpoint('Get the authenticated account profile', 'Authentication', {
        roles: 'Customer, Sakhi, Tailor, or Admin', successSchema: envelope(ref('UserProfile')),
        errors: { '403': 'Account is unavailable.' }
      }),
      patch: endpoint('Update the authenticated account name or language', 'Authentication', {
        roles: 'Customer, Sakhi, Tailor, or Admin', body: 'UpdateMe',
        successSchema: envelope(ref('UserProfile')), errors: { '403': 'Account is unavailable.' }
      })
    },
    '/api/v1/auth/update-me': {
      patch: endpoint('Update the authenticated account name or language (legacy alias)', 'Authentication', {
        roles: 'Customer, Sakhi, Tailor, or Admin', body: 'UpdateMe', successSchema: envelope(ref('UserProfile')),
        errors: { '403': 'Account is unavailable.' }
      })
    },
    '/api/v1/auth/profile/avatar': {
      patch: endpoint('Set or clear the authenticated account avatar', 'Authentication', {
        roles: 'Customer, Sakhi, Tailor, or Admin', body: 'AvatarUpdate', successSchema: envelope(ref('UserProfile')),
        errors: { '403': 'Account is unavailable.' }
      })
    },
    '/api/v1/tailors': {
      get: endpoint('List tailor profiles', 'Tailors', {
        successSchema: listEnvelope(ref('TailorProfile'))
      })
    },
    '/api/v1/tailors/me': {
      get: endpoint('Get the authenticated Sakhi profile using the Tailor route', 'Tailors', {
        roles: 'Sakhi/Tailor', successSchema: envelope(ref('TailorProfile')),
        errors: { '404': 'No approved tailor profile exists for this account.' }
      })
    },
    '/api/v1/tailors/nearby': {
      get: endpoint('Find approved Sakhis near a location', 'Tailors', {
        query: [
          { name: 'state', in: 'query', schema: { type: 'string', default: 'Uttar Pradesh', example: 'Uttar Pradesh' } },
          { name: 'district', in: 'query', schema: { type: 'string', default: 'Lucknow', example: 'Lucknow' } },
          { name: 'village', in: 'query', schema: { type: 'string', default: 'Mohanlalganj', example: 'Example Village' } }
        ],
        successSchema: listEnvelope(ref('TailorProfile'))
      })
    },
    '/api/v1/tailors/designs': {
      get: endpoint('List available designs from approved Sakhis', 'Tailors', {
        successSchema: listEnvelope(ref('Design'))
      })
    },
    '/api/v1/tailors/{id}/designs': {
      get: endpoint('List designs for an approved Sakhi profile', 'Tailors', {
        params: params('id', 'MongoDB Sakhi profile ObjectId.'), successSchema: listEnvelope(ref('Design')),
        errors: { '404': 'Approved Sakhi profile was not found.' }
      }),
      post: endpoint('Add a design to the Sakhi catalog', 'Tailors', {
        roles: 'Sakhi/Tailor (own profile)', params: params('id', 'MongoDB Sakhi profile ObjectId.'),
        body: 'DesignCreate', success: 201, successSchema: envelope(ref('Design')),
        errors: { '400': 'An associated service or Sakhi price is invalid.', '404': 'Approved profile was not found.' }
      })
    },
    '/api/v1/tailors/{id}': {
      get: endpoint('Get a tailor profile', 'Tailors', {
        params: params('id', 'MongoDB Sakhi profile ObjectId.'), successSchema: envelope(ref('TailorProfile')),
        errors: { '404': 'Tailor profile was not found.' }
      }),
      patch: endpoint('Update a Sakhi profile and public details', 'Tailors', {
        roles: 'Sakhi/Tailor (own profile) or Admin', params: params('id', 'MongoDB Sakhi profile ObjectId.'),
        body: 'TailorProfileUpdate', successSchema: envelope(ref('TailorProfile')),
        errors: { '400': 'Phone updates require phone verification.', '404': 'Tailor profile or account was not found.' }
      })
    },
    '/api/v1/tailors/{id}/gallery': {
      post: endpoint('Add a JPEG photo to the Sakhi gallery', 'Tailors', {
        roles: 'Sakhi/Tailor (own profile)', params: params('id', 'MongoDB Sakhi profile ObjectId.'),
        body: 'GalleryImage', success: 201, successSchema: envelope(ref('TailorProfile')),
        errors: { '400': 'Gallery already contains 24 photos or image is invalid.', '404': 'Approved profile was not found.' }
      })
    },
    '/api/v1/tailors/{id}/gallery/{imageIndex}': {
      delete: endpoint('Remove a photo from the Sakhi gallery', 'Tailors', {
        roles: 'Sakhi/Tailor (own profile)',
        params: [
          pathId('id', 'MongoDB Sakhi profile ObjectId.'),
          { name: 'imageIndex', in: 'path', required: true, schema: { type: 'integer', minimum: 0, example: 0 } }
        ],
        successSchema: envelope(ref('TailorProfile')),
        errors: { '404': 'Profile or gallery image was not found.', '409': 'Gallery changed; reload and retry.' }
      })
    },
    '/api/v1/tailors/{id}/capacity': {
      post: endpoint('Set the legacy tailor capacity limit', 'Tailors', {
        roles: 'Sakhi/Tailor (own profile)', params: params('id', 'Tailor profile identifier.'),
        body: 'CapacityUpdate', successSchema: envelope(ref('TailorProfile')),
        errors: { '400': 'Capacity must be an integer from 1 to 50.', '404': 'Profile was not found.' }
      })
    },
    '/api/v1/tailors/{id}/designs/{designId}/service': {
      patch: endpoint('Link or unlink a catalog design to a service', 'Tailors', {
        roles: 'Sakhi/Tailor (own profile)',
        params: [
          pathId('id', 'MongoDB Sakhi profile ObjectId.'),
          { name: 'designId', in: 'path', required: true, schema: { type: 'string', example: 'design-example-1' } }
        ],
        body: 'DesignServiceUpdate', successSchema: envelope(ref('Design')),
        errors: { '400': 'Service is inactive or Sakhi has no valid rate.', '404': 'Design or approved profile was not found.' }
      })
    },
    '/api/v1/tailors/{id}/designs/{designId}': {
      delete: endpoint('Remove a design from the catalog', 'Tailors', {
        roles: 'Sakhi/Tailor (own profile)',
        params: [
          pathId('id', 'MongoDB Sakhi profile ObjectId.'),
          { name: 'designId', in: 'path', required: true, schema: { type: 'string', example: 'design-example-1' } }
        ],
        successSchema: envelope(undefined, true), errors: { '404': 'Design or profile was not found.' }
      })
    },
    '/api/v1/tailors/availability': {
      post: endpoint('Update legacy tailor availability', 'Tailors', {
        roles: 'Sakhi/Tailor (own profile)', body: 'AvailabilityUpdate', successSchema: envelope(ref('TailorProfile')),
        errors: { '404': 'Profile was not found or availability is invalid.' }
      })
    },
    '/api/v1/sakhis/applications': {
      post: endpoint('Submit a Sakhi application', 'Sakhis', {
        roles: 'Customer', body: 'TailorApplication', success: 201, successSchema: envelope(ref('TailorProfile')),
        errors: { '400': 'Application data is invalid or account location is incomplete.', '403': 'Account is unavailable.', '409': 'Application is already pending or approved.' }
      })
    },
    '/api/v1/sakhis': {
      get: endpoint('List Sakhi profiles for administration', 'Sakhis', {
        roles: 'Admin',
        query: [
          ...pageQuery,
          { name: 'approved', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } }
        ],
        successSchema: paginatedEnvelope(ref('JsonObject'))
      })
    },
    '/api/v1/sakhis/me': {
      get: endpoint('Get the authenticated Sakhi profile', 'Sakhis', {
        roles: 'Sakhi/Tailor', successSchema: envelope(ref('JsonObject')),
        errors: { '404': 'Sakhi profile was not found.' }
      }),
      patch: endpoint('Update Sakhi location and availability settings', 'Sakhis', {
        roles: 'Sakhi/Tailor',
        body: 'SakhiProfileUpdate',
        successSchema: envelope(ref('JsonObject')), errors: { '404': 'Sakhi profile was not found.' }
      })
    },
    '/api/v1/sakhis/{id}/services': {
      get: endpoint('List active service rates for an approved Sakhi', 'Sakhis', {
        params: params('id', 'MongoDB Sakhi profile ObjectId.'), successSchema: envelope(arrayOf(ref('JsonObject'))),
        errors: { '404': 'Approved Sakhi profile was not found.' }
      })
    },
    '/api/v1/sakhis/{id}/approval': {
      patch: endpoint('Approve or reject a Sakhi application', 'Sakhis', {
        roles: 'Admin', params: params('id', 'MongoDB Sakhi profile ObjectId.'),
        body: 'SakhiApproval', successSchema: envelope(ref('JsonObject')),
        errors: { '404': 'Sakhi profile was not found.' }
      })
    },
    '/api/v1/sakhis/{id}/block': {
      patch: endpoint('Block or unblock a Sakhi account', 'Sakhis', {
        roles: 'Admin', params: params('id', 'MongoDB Sakhi profile ObjectId.'),
        body: 'SakhiBlock', successSchema: envelope(ref('JsonObject')),
        errors: { '404': 'Sakhi profile was not found.' }
      })
    },
    '/api/v1/sakhis/me/prices': {
      get: endpoint('List the authenticated approved Sakhi’s service rates', 'Sakhis', {
        roles: 'Sakhi/Tailor', successSchema: envelope(arrayOf(ref('JsonObject'))),
        errors: { '403': 'Only an approved Sakhi can manage service prices.' }
      }),
      put: endpoint('Create or update the authenticated Sakhi’s service rates', 'Sakhis', {
        roles: 'Sakhi/Tailor', body: 'SakhiPriceUpdate', successSchema: envelope(arrayOf(ref('JsonObject'))),
        errors: {
          '400': 'Price is invalid, duplicated, or outside the service price band.',
          '403': 'Only an approved Sakhi can manage service prices.',
          '404': 'Service is missing or inactive.'
        }
      })
    },
    '/api/v1/sakhis/me/service-area': {
      patch: endpoint('Update the Sakhi serviceable pincodes and label', 'Sakhis', {
        roles: 'Sakhi/Tailor', body: 'SakhiServiceArea', successSchema: envelope(ref('JsonObject')),
        errors: { '404': 'Sakhi profile was not found.' }
      })
    },
    '/api/v1/orders/quote': {
      post: endpoint('Calculate a server-side order quote', 'Orders', {
        roles: 'Customer', body: 'QuoteRequest',
        successSchema: envelope({
          type: 'object', required: ['unitPrice', 'quantity', 'deliveryFee', 'total', 'estimatedDays'],
          properties: {
            unitPrice: { type: 'number', example: 300 }, quantity: { type: 'integer', example: 2 },
            deliveryFee: { type: 'number', nullable: true }, total: { type: 'number', example: 600 },
            estimatedDays: { type: 'integer', example: 3 }
          }
        }),
        errors: {
          '400': 'Quote fields, pincode, or selected service/design are invalid.',
          '404': 'Sakhi or service was not found.',
          '409': 'Sakhi is unavailable or weekly capacity is full.',
          '429': 'Quote rate limit exceeded.'
        }
      })
    },
    '/api/v1/orders': {
      get: endpoint('List orders visible to the authenticated role', 'Orders', {
        roles: 'Customer, Sakhi/Tailor, or Admin', query: [
          ...pageQuery,
          { name: 'status', in: 'query', schema: { type: 'string', enum: [...orderStatuses, 'placed', 'rejected'] } }
        ],
        successSchema: paginatedEnvelope(ref('Order')),
        errors: { '403': 'Sakhi profile was not found.' }
      }),
      post: endpoint('Create an order', 'Orders', {
        roles: 'Customer', body: 'CreateOrder',
        headers: [{
          name: 'Idempotency-Key', in: 'header', required: false,
          description: 'Optional deduplication key; if supplied, 16–128 letters, digits, underscores, or hyphens.',
          schema: { type: 'string', pattern: '^[A-Za-z0-9_-]{16,128}$', example: 'order-example-key-0001' }
        }],
        success: 201, successSchema: envelope(ref('Order')),
        additionalSuccess: { '200': 'Previously created order returned after a matching idempotency-key replay.' },
        errors: {
          '400': 'Order body or Idempotency-Key is invalid.',
          '404': 'Sakhi or service was not found.',
          '409': 'Pricing, capacity, availability, or idempotency conflict.'
        }
      })
    },
    '/api/v1/orders/offered': {
      get: endpoint('List open orders offered to the authenticated Sakhi', 'Orders', {
        roles: 'Sakhi/Tailor', query: pageQuery,
        successSchema: paginatedEnvelope({
          type: 'object',
          properties: {
            _id: { type: 'string', example: '0123456789abcdef01234567' },
            orderNumber: { type: 'string', example: 'SK-2099-ABC1234567' },
            status: { type: 'string', example: 'requested' },
            deliveryPincode: { type: 'string', example: '000000' },
            itemCount: { type: 'integer', example: 1 },
            totalAmount: { type: 'number', example: 600 },
            estimatedDays: { type: 'integer', example: 3 },
            deadline: { type: 'string', format: 'date-time' },
            createdAt: { type: 'string', format: 'date-time' }
          }
        }),
        errors: { '403': 'An approved, available Sakhi profile is required.' }
      })
    },
    '/api/v1/orders/{id}': {
      get: endpoint('Get an order visible to the authenticated account', 'Orders', {
        roles: 'Customer, Sakhi/Tailor, or Admin', params: params('id', 'MongoDB order ObjectId.'),
        successSchema: envelope(ref('Order')), errors: { '404': 'Order was not found or is not visible to this account.' }
      })
    },
    '/api/v1/orders/{id}/cancel': {
      patch: endpoint('Cancel an order', 'Orders', {
        roles: 'Customer (own order) or Admin', params: params('id', 'MongoDB order ObjectId.'),
        body: 'OrderNote', successSchema: envelope(ref('Order')),
        errors: { '404': 'Order was not found or is not visible.', '409': 'Order status transition is not allowed.' }
      })
    },
    '/api/v1/orders/{id}/assign': {
      patch: endpoint('Assign or reassign an order to a Sakhi', 'Orders', {
        roles: 'Admin', params: params('id', 'MongoDB order ObjectId.'), body: 'AssignOrder',
        successSchema: envelope(ref('Order')),
        errors: { '400': 'Sakhi ID is invalid.', '404': 'Order or Sakhi was not found.', '409': 'Status, capacity, or selected Sakhi pricing does not permit assignment.' }
      })
    },
    '/api/v1/orders/{id}/accept': {
      patch: endpoint('Accept an assigned order', 'Orders', {
        roles: 'Sakhi/Tailor (assigned Sakhi)', params: params('id', 'MongoDB order ObjectId.'),
        successSchema: envelope(ref('Order')), errors: { '404': 'Order was not found or is not visible.', '409': 'Order status transition is not allowed.' }
      })
    },
    '/api/v1/orders/{id}/reject': {
      patch: endpoint('Reject an assigned order', 'Orders', {
        roles: 'Sakhi/Tailor (assigned Sakhi)', params: params('id', 'MongoDB order ObjectId.'),
        successSchema: envelope(ref('Order')), errors: { '404': 'Order was not found or is not visible.', '409': 'Order status transition is not allowed.' }
      })
    },
    '/api/v1/orders/{id}/cash-payment': {
      patch: endpoint('Confirm cash receipt after order handover', 'Orders', {
        roles: 'Sakhi/Tailor (assigned Sakhi)', params: params('id', 'MongoDB order ObjectId.'),
        successSchema: envelope(ref('Order')),
        errors: { '403': 'An approved Sakhi profile is required.', '409': 'Cash cannot be confirmed for this order state.' }
      })
    },
    '/api/v1/orders/{id}/payment-method': {
      patch: endpoint('Set the order payment method to cash on delivery', 'Orders', {
        roles: 'Customer (own order)', params: params('id', 'MongoDB order ObjectId.'),
        body: 'PaymentMethodUpdate', successSchema: envelope(ref('Order')),
        errors: { '404': 'Order was not found.', '409': 'Payment is in progress or payment method cannot be changed.' }
      })
    },
    '/api/v1/orders/{id}/status': {
      patch: endpoint('Advance or cancel an order lifecycle status', 'Orders', {
        roles: 'Customer, Sakhi/Tailor, or Admin', params: params('id', 'MongoDB order ObjectId.'),
        body: 'OrderStatusUpdate', successSchema: envelope(ref('Order')),
        errors: { '400': 'Assignment must use the dedicated assignment endpoint.', '404': 'Order was not found or is not visible.', '409': 'Requested status transition is not allowed.' }
      })
    },
    '/api/v1/custom-requests': {
      get: endpoint('List custom requests visible to the authenticated role', 'Custom requests', {
        roles: 'Customer, Sakhi/Tailor, or Admin',
        query: [{ name: 'village', in: 'query', schema: { type: 'string', example: 'Example Village' } }],
        successSchema: listEnvelope(ref('CustomRequest'))
      }),
      post: endpoint('Post a custom design request', 'Custom requests', {
        roles: 'Customer', body: 'CustomRequestCreate', success: 201,
        successSchema: envelope(ref('CustomRequest')),
        errors: { '400': 'Custom request details are invalid.' }
      })
    },
    '/api/v1/custom-requests/{id}/quotes': {
      post: endpoint('Submit a quote for a custom request', 'Custom requests', {
        roles: 'Sakhi/Tailor', params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', example: 'req_example_01' } }],
        body: 'SubmitQuote', successSchema: envelope(ref('QuoteOffer')),
        errors: { '400': 'Quote details are invalid.', '404': 'Custom request was not found.' }
      })
    },
    '/api/v1/custom-requests/{id}/accept-quote': {
      post: endpoint('Accept a quote and create an order', 'Custom requests', {
        roles: 'Customer (request owner)',
        params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', example: 'req_example_01' } }],
        body: 'AcceptQuote', successSchema: envelope(ref('Order')),
        errors: { '403': 'Request belongs to another customer.', '404': 'Request or quote was not found.', '409': 'Request already has an accepted quote or idempotency conflict.' }
      })
    },
    '/api/v1/locations': {
      get: endpoint('List supported states, districts, and villages', 'Locations', {
        successSchema: listEnvelope(ref('LocationState'))
      })
    },
    '/api/v1/locations/villages': {
      post: endpoint('Add a village to an existing district', 'Locations', {
        roles: 'Admin', body: 'AddVillage', success: 201,
        successSchema: envelope(arrayOf(ref('LocationState'))),
        errors: { '400': 'State, district, or village input is invalid.', '404': 'State or district was not found.' }
      })
    },
    '/api/v1/notifications': {
      get: endpoint('List notifications visible to the authenticated role', 'Notifications', {
        roles: 'Customer, Sakhi/Tailor, or Admin', successSchema: listEnvelope(ref('Notification'))
      }),
      post: endpoint('Create a notification', 'Notifications', {
        roles: 'Admin', body: 'NotificationCreate', success: 201,
        successSchema: envelope(ref('Notification')), errors: { '400': 'Notification details are invalid.' }
      })
    },
    '/api/v1/notifications/broadcast': {
      post: endpoint('Broadcast a notification to a target role', 'Notifications', {
        roles: 'Admin', body: 'BroadcastCreate', success: 201,
        successSchema: envelope(ref('Notification')), errors: { '400': 'Broadcast details are invalid.' }
      })
    },
    '/api/v1/admin/tailors': {
      get: endpoint('List Sakhi applications and tailor profiles', 'Admin', {
        roles: 'Admin', successSchema: listEnvelope(ref('TailorProfile'))
      })
    },
    '/api/v1/admin/stats': {
      get: endpoint('Get platform statistics', 'Admin', {
        roles: 'Admin',
        successSchema: envelope({
          type: 'object',
          properties: {
            totalCustomers: { type: 'integer' }, verifiedCustomers: { type: 'integer' },
            unverifiedCustomers: { type: 'integer' }, verifiedCustomerPercentage: { type: 'number' },
            totalTailors: { type: 'integer' }, verifiedTailors: { type: 'integer' },
            pendingTailors: { type: 'integer' }, totalOrders: { type: 'integer' },
            activeOrders: { type: 'integer' }, completedOrders: { type: 'integer' },
            totalRevenue: { type: 'number' }
          }
        })
      })
    },
    '/api/v1/admin/users': {
      get: endpoint('List customer accounts', 'Admin', {
        roles: 'Admin', query: pageQuery,
        successSchema: paginatedEnvelope(ref('UserProfile'))
      })
    },
    '/api/v1/admin/complaints': {
      get: endpoint('List complaints', 'Admin', {
        roles: 'Admin', successSchema: listEnvelope(ref('JsonObject'))
      })
    },
    '/api/v1/admin/users/{id}/block': {
      post: endpoint('Block or unblock a customer account', 'Admin', {
        roles: 'Admin', params: params('id', 'MongoDB customer user ObjectId.'),
        body: 'BlockCustomer', successSchema: envelope(ref('UserProfile')),
        errors: { '404': 'Customer account was not found.' }
      })
    },
    '/api/v1/admin/complaints/{id}/resolve': {
      post: endpoint('Resolve or update a complaint', 'Admin', {
        roles: 'Admin',
        params: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', example: 'complaint-example-1' } }],
        body: 'ResolveComplaint', successSchema: envelope(ref('JsonObject')),
        errors: { '404': 'Complaint was not found.' }
      })
    },
    '/api/v1/admin/tailors/{id}/verify': {
      patch: endpoint('Approve or reject a Sakhi application', 'Admin', {
        roles: 'Admin', params: params('id', 'MongoDB Sakhi profile ObjectId.'),
        body: 'VerifyTailor', successSchema: envelope(ref('TailorProfile')),
        errors: { '400': 'isVerified must be a boolean.', '404': 'Tailor profile or application was not found.' }
      }),
      post: endpoint('Approve or reject a Sakhi application (legacy alias)', 'Admin', {
        roles: 'Admin', params: params('id', 'MongoDB Sakhi profile ObjectId.'),
        body: 'VerifyTailor', successSchema: envelope(ref('TailorProfile')),
        errors: { '400': 'isVerified must be a boolean.', '404': 'Tailor profile or application was not found.' }
      })
    },
    '/api/v1/payments/order/{orderId}': {
      get: endpoint('List payments recorded for an order', 'Payments', {
        roles: 'Customer, Sakhi/Tailor, or Admin', params: params('orderId', 'MongoDB order ObjectId.'),
        successSchema: listEnvelope(ref('JsonObject')), errors: { '404': 'Order was not found or is not visible.' }
      })
    },
    '/api/v1/payments/razorpay/orders': {
      post: endpoint('Create a Razorpay checkout order', 'Payments', {
        roles: 'Customer', body: 'PaymentOrderCreate',
        headers: [{
          name: 'Idempotency-Key', in: 'header', required: true,
          description: '16–128 ASCII letters, digits, underscores, or hyphens.',
          schema: { type: 'string', minLength: 16, maxLength: 128, pattern: '^[A-Za-z0-9_-]{16,128}$', example: 'payment-example-key-0001' }
        }],
        success: 201,
        successSchema: envelope({
          type: 'object', required: ['orderId', 'amount', 'currency', 'keyId'],
          properties: {
            orderId: { type: 'string', example: 'order_example' },
            amount: { type: 'integer', example: 60000, description: 'Amount in paise.' },
            currency: { type: 'string', enum: ['INR'], example: 'INR' },
            keyId: { type: 'string', description: 'Public Razorpay key identifier configured by the server; never a secret.' }
          }
        }),
        errors: { '400': 'Payment details or Idempotency-Key are invalid.', '404': 'Order was not found.', '409': 'Order is paid, payment initialization conflicts, or order state changed.', '502': 'Payment provider could not create checkout.', '503': 'Online payments are not configured.' }
      })
    },
    '/api/v1/payments/razorpay/verify': {
      post: endpoint('Verify a captured Razorpay payment', 'Payments', {
        roles: 'Customer', body: 'PaymentVerify',
        successSchema: envelope(ref('JsonObject')),
        errors: { '400': 'Payment fields or signature are invalid.', '404': 'Payment order was not found.', '409': 'Payment is not ready/captured or verification conflicts.', '502': 'Provider could not confirm payment.', '503': 'Online payments are not configured.' }
      })
    },
    '/api/v1/payments/razorpay/webhook': {
      post: endpoint('Receive a Razorpay webhook', 'Payments', {
        headers: [{
          name: 'x-razorpay-signature', in: 'header', required: true,
          description: 'HMAC-SHA256 signature generated with the configured webhook secret.',
          schema: { type: 'string', example: 'fake-signature-value' }
        }],
        body: 'RazorpayWebhook',
        successSchema: {
          type: 'object', required: ['success', 'received'],
          properties: { success: { type: 'boolean', example: true }, received: { type: 'boolean', example: true } }
        },
        errors: { '400': 'Webhook signature or raw request is missing.', '401': 'Webhook signature is invalid.', '409': 'Order is not awaiting this payment.', '503': 'Online payments are not configured.' }
      })
    },
    '/api/v1/reviews/sakhi/{sakhiId}': {
      get: endpoint('List reviews for a Sakhi', 'Reviews', {
        params: params('sakhiId', 'MongoDB Sakhi profile ObjectId.'),
        successSchema: envelope(arrayOf(ref('Review'))), errors: { '400': 'Sakhi ID is invalid.', '404': 'Sakhi profile was not found.' }
      })
    },
    '/api/v1/reviews/admin': {
      get: endpoint('List recent reviews for administration', 'Reviews', {
        roles: 'Admin', successSchema: envelope(arrayOf(ref('Review')))
      })
    },
    '/api/v1/reviews': {
      post: endpoint('Review a completed order', 'Reviews', {
        roles: 'Customer (order owner)', body: 'ReviewCreate', success: 201,
        successSchema: envelope({
          type: 'object', required: ['review', 'rating', 'ratingCount'],
          properties: { review: ref('Review'), rating: { type: 'number', example: 5 }, ratingCount: { type: 'integer', example: 1 } }
        }),
        errors: { '404': 'Order was not found.', '409': 'Order is incomplete or already reviewed.' }
      })
    },
    '/api/v1/reviews/{reviewId}': {
      delete: endpoint('Delete a review and recalculate the Sakhi rating', 'Reviews', {
        roles: 'Admin', params: params('reviewId', 'MongoDB review ObjectId.'),
        successSchema: envelope({
          type: 'object', properties: { rating: { type: 'number' }, ratingCount: { type: 'integer' } }
        }),
        errors: { '400': 'Review ID is invalid.', '404': 'Review was not found.' }
      })
    },
    '/api/v1/payouts/generate': {
      post: endpoint('Generate a pending Sakhi payout for completed unpaid orders', 'Payouts', {
        roles: 'Admin', body: 'PayoutCreate', success: 201, successSchema: envelope(ref('Payout')),
        errors: { '404': 'Sakhi was not found.', '409': 'There are no completed unpaid orders.' }
      })
    },
    '/api/v1/payouts': {
      post: endpoint('Generate a pending Sakhi payout (alias)', 'Payouts', {
        roles: 'Admin', body: 'PayoutCreate', success: 201, successSchema: envelope(ref('Payout')),
        errors: { '404': 'Sakhi was not found.', '409': 'There are no completed unpaid orders.' }
      })
    },
    '/api/v1/payouts/{id}/paid': {
      patch: endpoint('Mark a payout as paid', 'Payouts', {
        roles: 'Admin', params: params('id', 'MongoDB payout ObjectId.'), body: 'PayoutPaid',
        successSchema: envelope(ref('Payout')),
        errors: { '404': 'Payout was not found.', '409': 'Payout has already been marked paid.' }
      })
    },
    '/api/v1/payouts/me': {
      get: endpoint('List payouts for the authenticated Sakhi', 'Payouts', {
        roles: 'Sakhi/Tailor', successSchema: envelope(arrayOf(ref('Payout'))),
        errors: { '403': 'Sakhi profile was not found.' }
      })
    },
    '/api/v1/payouts/earnings': {
      get: endpoint('Get earnings totals and payout history for the authenticated Sakhi', 'Payouts', {
        roles: 'Sakhi/Tailor',
        successSchema: envelope({
          type: 'object',
          required: ['total', 'paid', 'pending', 'payouts'],
          properties: {
            total: { type: 'number', example: 1200 },
            paid: { type: 'number', example: 0 },
            pending: { type: 'number', example: 1200 },
            payouts: arrayOf(ref('Payout'))
          }
        }),
        errors: { '403': 'Sakhi profile was not found.' }
      })
    },
    '/api/v1/waitlist': {
      post: endpoint('Join the service waitlist', 'Waitlist', {
        body: 'WaitlistRequest', success: 201, successSchema: envelope(undefined, true),
        errors: { '429': 'Waitlist rate limit exceeded.' }
      })
    }
  };

  Object.assign(paths, servicePaths('/api/v1/categories'), servicePaths('/api/v1/services'));
  if (includeDebugProxy) {
    paths['/api/v1/debug/proxy'] = {
      get: endpoint('Inspect reverse-proxy request metadata', 'System', {
        successSchema: envelope({
          type: 'object',
          required: ['ip', 'xForwardedFor'],
          properties: {
            ip: { type: 'string', example: '127.0.0.1' },
            xForwardedFor: { type: 'string', nullable: true, example: null }
          }
        }),
        description: 'Only registered when TRUST_PROXY_DIAGNOSTICS=true. Do not expose this diagnostic route publicly unless operationally required.'
      })
    };
  }

  return {
    openapi: '3.0.3',
    info: {
      title: 'SakhiSilai API',
      version: '1.0.0',
      description: [
        'OpenAPI reference for routes currently registered by the SakhiSilai Express backend.',
        'Protected APIs require a Bearer access JWT. Customer, Sakhi/Tailor, and Admin role requirements are stated per operation.',
        'Session creation sets an HttpOnly `refreshToken` cookie. Refresh and logout use this cookie; the refresh token is not a request-body field.',
        'All examples contain synthetic values only. Never paste production credentials, tokens, customer records, or payment secrets into this document.'
      ].join('\n\n')
    },
    servers: [
      { url: 'https://sakhisilai.onrender.com', description: 'SakhiSilai backend' },
      { url: 'http://localhost:5000', description: 'Local backend' }
    ],
    tags: [
      { name: 'System' }, { name: 'Authentication' }, { name: 'Tailors' }, { name: 'Sakhis' },
      { name: 'Orders' }, { name: 'Custom requests' }, { name: 'Locations' }, { name: 'Service catalog' },
      { name: 'Notifications' }, { name: 'Admin' }, { name: 'Payments' }, { name: 'Reviews' },
      { name: 'Payouts' }, { name: 'Waitlist' }
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Short-lived SakhiSilai access JWT. Obtain through a session-creating endpoint; never include a real token in examples.'
        },
        FirebaseIdToken: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'Firebase ID Token',
          description: 'Firebase phone-auth ID token supplied as Authorization: Bearer <token>. It is exchanged for a SakhiSilai session.'
        },
        RefreshCookie: {
          type: 'apiKey',
          in: 'cookie',
          name: 'refreshToken',
          description: 'HttpOnly refresh cookie set by the backend. Secure and SameSite=None in production; valid for seven days and rotated on refresh.'
        }
      },
      schemas
    },
    paths
  };
}

export const swaggerSpec = createSwaggerSpec(false);

export function setupSwagger(app: Express, includeDebugProxy = false) {
  const spec = includeDebugProxy ? createSwaggerSpec(true) : swaggerSpec;
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(spec, {
    customCss: '.swagger-ui .topbar { display: none }',
    customSiteTitle: 'SakhiSilai API'
  }));
  app.get('/api-docs.json', (_req, res) => {
    res.type('application/json').send(spec);
  });
}
