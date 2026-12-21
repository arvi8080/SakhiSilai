import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';
import { Express } from 'express';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Ã°Å¸Â§Âµ SakhiSilai API Documentation',
      version: '1.0.0',
      description: `
**SakhiSilai** - Hyperlocal Women Tailoring Platform for Small-Town India (*Ghar Se Hunar, Apni Kamai*).

### Features Covered in API:
- Ã°Å¸â€œÂ **Hyperlocal Tailor Discovery Engine** (Village, District, State filtering with distance scoring)
- Ã°Å¸Â§Âµ **Order Creation & Status Lifecycle Tracking** (Requested, Accepted, Cutting, Stitching, Quality Check, Ready, Completed)
- Ã°Å¸â€œÂ¸ **Custom Design Bidding** (Customer photo upload, tailor quote submission & acceptance flow)
- Ã°Å¸â€Â **Role-based Authentication** (Customer, Tailor, Admin)
- Ã°Å¸â€œÅ  **Admin Analytics & Tailor Verification System**
- Ã°Å¸ÂÆ’ **MongoDB Persistent Engine**
`,
      contact: {
        name: 'SakhiSilai Support Team',
        email: 'support@sakhisilai.org',
        url: 'https://github.com/arvi8080/SakhiSilai'
      }
    },
    servers: [
      {
        url: 'http://localhost:5000',
        description: 'Local Development Server (MongoDB)'
      },
      {
        url: 'https://sakhisilai.onrender.com',
        description: 'Render Production Cloud Server'
      }
    ],
    components: {
      schemas: {
        TailorProfile: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 't_sunita' },
            name: { type: 'string', example: 'Sunita Devi' },
            phone: { type: 'string', example: '9876543210' },
            village: { type: 'string', example: 'Mohanlalganj' },
            district: { type: 'string', example: 'Lucknow' },
            state: { type: 'string', example: 'Uttar Pradesh' },
            availability: { type: 'string', enum: ['available', 'busy', 'offline'], example: 'available' },
            rating: { type: 'number', example: 4.9 },
            reviewCount: { type: 'integer', example: 28 },
            completedOrdersCount: { type: 'integer', example: 42 },
            currentActiveOrders: { type: 'integer', example: 2 },
            maxActiveOrders: { type: 'integer', example: 5 },
            isVerified: { type: 'boolean', example: true },
            servicesOffered: {
              type: 'array',
              items: { type: 'string' },
              example: ['Blouse Stitching', 'Suit & Salwar', 'Kurti']
            }
          }
        },
        Order: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'ord_1788774533865' },
            orderNumber: { type: 'string', example: 'SK-2026-626' },
            customerId: { type: 'string', example: 'u_pria' },
            customerName: { type: 'string', example: 'Priya Singh' },
            customerPhone: { type: 'string', example: '9812345678' },
            customerVillage: { type: 'string', example: 'Mohanlalganj' },
            customerDistrict: { type: 'string', example: 'Lucknow' },
            customerState: { type: 'string', example: 'Uttar Pradesh' },
            tailorId: { type: 'string', example: 't_sunita' },
            tailorName: { type: 'string', example: 'Sunita Devi' },
            categoryName: { type: 'string', example: 'Blouse Stitching' },
            designTitle: { type: 'string', example: 'Gold Border Embroidered Blouse' },
            price: { type: 'number', example: 450 },
            paymentStatus: { type: 'string', enum: ['cash_pending', 'online_pending', 'online_processing', 'advance_paid', 'fully_paid', 'cash_received'], example: 'cash_pending' },
            status: {
              type: 'string',
              enum: ['requested', 'accepted', 'fabric_received', 'cutting_started', 'stitching', 'quality_check', 'ready', 'completed', 'cancelled'],
              example: 'stitching'
            },
            createdAt: { type: 'string', example: '2026-09-07T09:48:53.865Z' }
          }
        },
        OrderPlacementRequest: {
          type: 'object',
          required: [
            'sakhiId',
            'deliveryPincode',
            'items',
            'measurements',
            'fabricProvidedBy',
            'deadline',
            'deliveryAddress'
          ],
          properties: {
            serviceId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: '0123456789abcdef01234567' },
            sakhiId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$', example: 'abcdef0123456789abcdef01' },
            deliveryPincode: { type: 'string', pattern: '^\\d{6}$', example: '226301' },
            items: {
              type: 'array',
              minItems: 1,
              maxItems: 20,
              items: {
                type: 'object',
                required: ['quantity'],
                properties: {
                  quantity: { type: 'integer', minimum: 1, maximum: 100, example: 1 },
                  designId: { type: 'string', maxLength: 100, example: 'design-1' },
                  title: { type: 'string', maxLength: 100, example: 'Blouse design' }
                },
                additionalProperties: false
              }
            },
            measurements: { type: 'object', additionalProperties: true, example: { method: 'fabric-drop' } },
            fabricProvidedBy: { type: 'string', enum: ['customer', 'sakhi'] },
            referenceImages: { type: 'array', maxItems: 5, items: { type: 'string', format: 'uri' } },
            deadline: { type: 'string', format: 'date-time', example: '2026-09-15T23:59:59.999Z' },
            deliveryAddress: { type: 'string', minLength: 5, maxLength: 500, example: 'House 4, Mohanlalganj, Lucknow' },
            notes: { type: 'string', maxLength: 2000 }
          },
          additionalProperties: false
        },
        CustomDesignRequest: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'req_1788774589317' },
            customerId: { type: 'string', example: 'u_pria' },
            customerName: { type: 'string', example: 'Priya Singh' },
            customerVillage: { type: 'string', example: 'Mohanlalganj' },
            requestTitle: { type: 'string', example: 'Lehenga Choli Custom Stitching' },
            clothingCategory: { type: 'string', example: 'Lehenga' },
            referenceImage: { type: 'string', example: 'https://images.unsplash.com/photo-1583391733956-6c78276477e2' },
            status: { type: 'string', example: 'open' },
            offers: {
              type: 'array',
              items: {
                $ref: '#/components/schemas/QuoteOffer'
              }
            }
          }
        },
        QuoteOffer: {
          type: 'object',
          properties: {
            id: { type: 'string', example: 'off_1788774596179' },
            tailorId: { type: 'string', example: 't_sunita' },
            tailorName: { type: 'string', example: 'Sunita Devi' },
            price: { type: 'number', example: 1200 },
            estDays: { type: 'integer', example: 4 },
            note: { type: 'string', example: 'Includes heavy lining and piping' }
          }
        },
        ApiResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: true },
            message: { type: 'string', example: 'Operation completed successfully' },
            data: { type: 'object' }
          }
        }
      }
    },
    paths: {
      '/health': {
        get: {
          summary: 'API Health Check & Status',
          tags: ['System'],
          responses: {
            '200': {
              description: 'API Server is healthy and MongoDB is connected',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      status: { type: 'string', example: 'ok' },
                      service: { type: 'string', example: 'SakhiSilai Hyperlocal Women Tailoring Backend API' },
                      database: { type: 'string', example: 'MongoDB' },
                      timestamp: { type: 'string', example: '2026-09-07T09:46:27.830Z' }
                    }
                  }
                }
              }
            }
          }
        }
      },
      '/api/v1/auth/login': {
        post: {
          summary: 'Log in with email or phone and password',
          tags: ['Auth'],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['emailOrPhone', 'password'],
                  description: 'Provide emailOrPhone, email, or phone as the account identifier.',
                  properties: {
                    emailOrPhone: { type: 'string', example: '9812345678' },
                    email: { type: 'string', format: 'email', example: 'customer@example.com' },
                    phone: { type: 'string', example: '9812345678' },
                    password: { type: 'string', format: 'password', example: 'a-secure-password' }
                  }
                }
              }
            }
          },
          responses: {
            '200': { description: 'Login successful; returns an access token and safe user profile' },
            '400': { description: 'Email or phone and password are invalid' },
            '401': { description: 'Credentials are invalid' }
          }
        }
      },
      '/api/v1/auth/register': {
        post: {
          summary: 'Register a customer account',
          tags: ['Auth'],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name', 'phone', 'email', 'password', 'village', 'district'],
                  properties: {
                    name: { type: 'string', minLength: 2, maxLength: 100, example: 'Sushma Devi' },
                    phone: { type: 'string', pattern: '^\\+?[0-9]{10,15}$', example: '9811122233' },
                    email: { type: 'string', format: 'email', example: 'sushma@example.com' },
                    password: { type: 'string', format: 'password', minLength: 12, maxLength: 128 },
                    village: { type: 'string', minLength: 2, maxLength: 100, example: 'Mohanlalganj' },
                    district: { type: 'string', minLength: 2, maxLength: 100, example: 'Lucknow' },
                    state: { type: 'string', maxLength: 100, example: 'Uttar Pradesh' }
                  }
                }
              }
            }
          },
          responses: {
            '201': { description: 'Customer account created; returns an access token and safe user profile' },
            '400': { description: 'Account details are invalid' },
            '409': { description: 'Email or phone is already registered' }
          }
        }
      },
      '/api/v1/sakhis/applications': {
        post: {
          summary: 'Submit a tailor application',
          description: 'Creates a pending application for the authenticated customer. Applicant name and contact details are taken from the authenticated account.',
          tags: ['Tailor Applications'],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['bio', 'experienceYears', 'startingPrice'],
                  properties: {
                    bio: { type: 'string', minLength: 1, maxLength: 2000 },
                    experienceYears: { type: 'integer', minimum: 0, maximum: 60 },
                    startingPrice: { type: 'number', minimum: 100, maximum: 100000 },
                    skills: { type: 'array', maxItems: 30, items: { type: 'string', minLength: 1, maxLength: 100 } }
                  }
                }
              }
            }
          },
          responses: {
            '201': { description: 'Application submitted with pending status' },
            '400': { description: 'Application fields are invalid or the account has no saved location' },
            '401': { description: 'Authentication required' },
            '403': { description: 'Only customer accounts can apply' },
            '409': { description: 'A pending or approved application already exists' }
          }
        }
      },
      '/api/v1/sakhis/{id}/services': {
        get: {
          summary: 'List an approved Sakhi’s active services and saved rates',
          tags: ['Sakhi Services'],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }
          ],
          responses: {
            '200': { description: 'Active services with the Sakhi’s current MongoDB rate, bounded by the service price range' },
            '404': { description: 'Approved Sakhi profile is unavailable' }
          }
        }
      },
      '/api/v1/sakhis/me/prices': {
        get: {
          summary: 'List catalog services and the authenticated Sakhi’s saved rates',
          tags: ['Sakhi Services'],
          responses: {
            '200': { description: 'Active platform service catalog with per-Sakhi price and activation status' },
            '401': { description: 'Authentication required' },
            '403': { description: 'Only an approved Sakhi can manage rates' }
          }
        },
        put: {
          summary: 'Add or update the authenticated Sakhi’s service rates and availability',
          tags: ['Sakhi Services'],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['prices'],
                  properties: {
                    prices: {
                      type: 'array',
                      minItems: 1,
                      maxItems: 100,
                      items: {
                        type: 'object',
                        required: ['serviceId', 'price'],
                        properties: {
                          serviceId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
                          price: { type: 'number', minimum: 1, maximum: 100000 },
                          isActive: { type: 'boolean', default: true },
                          estimatedDays: { type: 'integer', minimum: 1, maximum: 365 }
                        }
                      }
                    }
                  }
                }
              }
            }
          },
          responses: {
            '200': { description: 'Sakhi’s service rates saved' },
            '400': { description: 'Rate is outside the configured service band or input is invalid' },
            '401': { description: 'Authentication required' },
            '403': { description: 'Only an approved Sakhi can manage rates' },
            '404': { description: 'Service does not exist or is inactive' }
          }
        }
      },
      '/api/v1/services': {
        post: {
          summary: 'Create a platform stitching service',
          tags: ['Service Catalog'],
          description: 'Admin-only. Sakhis configure their own rate and active status for each platform service.',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name', 'category', 'priceMin', 'priceMax', 'estimatedDays'],
                  properties: {
                    name: {
                      type: 'object',
                      required: ['en', 'hi', 'mr'],
                      properties: { en: { type: 'string' }, hi: { type: 'string' }, mr: { type: 'string' } }
                    },
                    category: { type: 'string' },
                    priceMin: { type: 'number', minimum: 1 },
                    priceMax: { type: 'number', minimum: 1 },
                    estimatedDays: { type: 'integer', minimum: 1, maximum: 365 },
                    isActive: { type: 'boolean', default: true }
                  }
                }
              }
            }
          },
          responses: {
            '201': { description: 'Service created' },
            '401': { description: 'Authentication required' },
            '403': { description: 'Admin role required' }
          }
        }
      },
      '/api/v1/services/all': {
        get: {
          summary: 'List all active and inactive platform services',
          tags: ['Service Catalog'],
          responses: {
            '200': { description: 'Service catalog entries' },
            '401': { description: 'Authentication required' },
            '403': { description: 'Admin role required' }
          }
        }
      },
      '/api/v1/services/{id}': {
        patch: {
          summary: 'Update a platform stitching service',
          tags: ['Service Catalog'],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }],
          requestBody: {
            required: true,
            content: { 'application/json': { schema: { type: 'object', additionalProperties: true } } }
          },
          responses: {
            '200': { description: 'Service updated' },
            '400': { description: 'Invalid price band or service data' },
            '401': { description: 'Authentication required' },
            '403': { description: 'Admin role required' },
            '404': { description: 'Service not found' }
          }
        },
        '/api/v1/tailors/{id}/designs/{designId}/service': {
          patch: {
            summary: 'Link an owned design to the Sakhi’s active service',
            tags: ['Sakhi Services'],
            parameters: [
              { name: 'id', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } },
              { name: 'designId', in: 'path', required: true, schema: { type: 'string' } }
            ],
            requestBody: {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: ['serviceId'],
                    properties: { serviceId: { type: 'string', nullable: true, pattern: '^[a-fA-F0-9]{24}$' } }
                  }
                }
              }
            },
            responses: {
              '200': { description: 'Design service link updated' },
              '400': { description: 'Service is inactive or has no valid rate for this Sakhi' },
              '401': { description: 'Authentication required' },
              '403': { description: 'Tailor role required' },
              '404': { description: 'Design or profile not found' }
            }
          }
        },
        delete: {
          summary: 'Deactivate a platform stitching service',
          tags: ['Service Catalog'],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' } }],
          responses: {
            '200': { description: 'Service deactivated without deleting saved Sakhi rates' },
            '401': { description: 'Authentication required' },
            '403': { description: 'Admin role required' },
            '404': { description: 'Service not found' }
          }
        }
      },
      '/api/v1/auth/password-reset/request': {
        post: {
          summary: 'Request a phone OTP to reset a password',
          description: 'Returns the same response for eligible and unknown numbers. SMS delivery must be configured.',
          tags: ['Auth'],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['phone'],
                  properties: { phone: { type: 'string', pattern: '^\\+?[0-9]{10,15}$' } }
                }
              }
            }
          },
          responses: {
            '202': { description: 'Request accepted without disclosing whether the number is registered' },
            '429': { description: 'Recovery request limit exceeded' },
            '503': { description: 'SMS delivery is unavailable' }
          }
        }
      },
      '/api/v1/auth/password-reset/confirm': {
        post: {
          summary: 'Reset a password using a phone OTP',
          tags: ['Auth'],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['requestId', 'phone', 'code', 'newPassword'],
                  properties: {
                    requestId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
                    phone: { type: 'string', pattern: '^\\+?[0-9]{10,15}$' },
                    code: { type: 'string', pattern: '^[0-9]{6}$' },
                    newPassword: { type: 'string', format: 'password', minLength: 12, maxLength: 128 }
                  }
                }
              }
            }
          },
          responses: {
            '200': { description: 'Password updated and previous sessions revoked' },
            '400': { description: 'Code is invalid or expired' },
            '429': { description: 'Recovery attempt limit exceeded' }
          }
        }
      },
      '/api/tailors/nearby': {
        get: {
          summary: 'Find Hyperlocal Tailors Nearby',
          tags: ['Tailors'],
          parameters: [
            { name: 'state', in: 'query', schema: { type: 'string', default: 'Uttar Pradesh' } },
            { name: 'district', in: 'query', schema: { type: 'string', default: 'Lucknow' } },
            { name: 'village', in: 'query', schema: { type: 'string', default: 'Mohanlalganj' } }
          ],
          responses: {
            '200': {
              description: 'List of matching tailors ranked by proximity score',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      count: { type: 'integer', example: 2 },
                      data: {
                        type: 'array',
                        items: { $ref: '#/components/schemas/TailorProfile' }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      },
      '/api/tailors/availability': {
        post: {
          summary: 'Update Tailor Work Availability',
          tags: ['Tailors'],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    tailorId: { type: 'string', example: 't_sunita' },
                    availability: { type: 'string', enum: ['available', 'busy', 'offline'], example: 'available' }
                  }
                }
              }
            }
          },
          responses: {
            '200': { description: 'Availability updated' }
          }
        }
      },
      '/api/v1/orders': {
        get: {
          summary: 'Get Orders List',
          tags: ['Orders'],
          parameters: [
            { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
            { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['requested', 'assigned', 'accepted', 'fabric_received', 'cutting_started', 'stitching', 'quality_check', 'ready', 'delivered', 'completed', 'cancelled'] } }
          ],
          responses: {
            '200': {
              description: 'List of orders',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      count: { type: 'integer', example: 3 },
                      data: { type: 'array', items: { $ref: '#/components/schemas/Order' } }
                    }
                  }
                }
              }
            }
          }
        },
        post: {
          summary: 'Create New Stitching Order',
          tags: ['Orders'],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/OrderPlacementRequest' }
              }
            }
          },
          responses: {
            '201': { description: 'Order created successfully' }
          }
        }
      },
      '/api/v1/orders/quote': {
        post: {
          summary: 'Calculate the current server-side order price',
          tags: ['Orders'],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['sakhiId', 'pincode', 'quantity'],
                  properties: {
                    sakhiId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
                    pincode: { type: 'string', pattern: '^\\d{6}$' },
                    serviceId: { type: 'string', pattern: '^[a-fA-F0-9]{24}$' },
                    designId: { type: 'string', minLength: 1, maxLength: 100 },
                    quantity: { type: 'integer', minimum: 1, maximum: 100 }
                  },
                  anyOf: [{ required: ['serviceId'] }, { required: ['designId'] }]
                }
              }
            }
          },
          responses: {
            '200': { description: 'Current service rate and saved design price; when a design is selected its final saved price replaces, rather than adds to, the service rate' },
            '400': { description: 'Service, design, rate, service-design link, or pincode is unavailable or invalid' },
            '409': { description: 'Sakhi is unavailable or weekly capacity has been reached' },
            '401': { description: 'Authentication required' },
            '403': { description: 'Customer role required' }
          }
        }
      },
      '/api/v1/orders/{id}/status': {
        patch: {
          summary: 'Update Order Lifecycle Status',
          tags: ['Orders'],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', example: 'ord_1788774533865' } }
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    status: { type: 'string', enum: ['requested', 'accepted', 'fabric_received', 'cutting_started', 'stitching', 'quality_check', 'ready', 'completed', 'cancelled'], example: 'stitching' },
                    labelEn: { type: 'string', example: 'Stitching in Progress' },
                    labelHi: { type: 'string', example: 'Ã Â¤Â¸Ã Â¤Â¿Ã Â¤Â²Ã Â¤Â¾Ã Â¤Ë† Ã Â¤Å“Ã Â¤Â¾Ã Â¤Â°Ã Â¥â‚¬ Ã Â¤Â¹Ã Â¥Ë†' }
                  }
                }
              }
            }
          },
          responses: {
            '200': { description: 'Order status updated' }
          }
        }
      },
      '/api/custom-requests': {
        get: {
          summary: 'List Custom Design Photo Requests',
          tags: ['Custom Design Bidding'],
          parameters: [
            { name: 'village', in: 'query', schema: { type: 'string', example: 'Mohanlalganj' } }
          ],
          responses: {
            '200': { description: 'Custom requests list' }
          }
        },
        post: {
          summary: 'Post Custom Design Photo Request',
          tags: ['Custom Design Bidding'],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/CustomDesignRequest' }
              }
            }
          },
          responses: {
            '201': { description: 'Custom request created' }
          }
        }
      },
      '/api/custom-requests/{id}/quotes': {
        post: {
          summary: 'Submit Tailor Quote for Custom Design',
          tags: ['Custom Design Bidding'],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', example: 'req_1788774589317' } }
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/QuoteOffer' }
              }
            }
          },
          responses: {
            '200': { description: 'Quote submitted successfully' }
          }
        }
      },
      '/api/custom-requests/{id}/accept-quote': {
        post: {
          summary: 'Accept Quote Offer & Convert to Active Order',
          tags: ['Custom Design Bidding'],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', example: 'req_1788774589317' } }
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    offerId: { type: 'string', example: 'off_1788774596179' }
                  }
                }
              }
            }
          },
          responses: {
            '200': { description: 'Quote accepted and order created' }
          }
        }
      },
      '/api/admin/stats': {
        get: {
          summary: 'Platform System Metrics & Analytics',
          tags: ['Admin Console'],
          responses: {
            '200': {
              description: 'Platform metrics report',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      success: { type: 'boolean', example: true },
                      data: {
                        type: 'object',
                        properties: {
                          totalCustomers: { type: 'integer', example: 1 },
                          verifiedCustomers: { type: 'integer', example: 0 },
                          unverifiedCustomers: { type: 'integer', example: 1 },
                          verifiedCustomerPercentage: { type: 'number', example: 0 },
                          totalTailors: { type: 'integer', example: 2 },
                          verifiedTailors: { type: 'integer', example: 2 },
                          totalOrders: { type: 'integer', example: 3 },
                          activeOrders: { type: 'integer', example: 3 },
                          completedOrders: { type: 'integer', example: 0 }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      },
      '/api/admin/tailors/{id}/verify': {
        post: {
          summary: 'Verify or Revoke Tailor Profile',
          tags: ['Admin Console'],
          parameters: [
            { name: 'id', in: 'path', required: true, schema: { type: 'string', example: 't_sunita' } }
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    isVerified: { type: 'boolean', example: true }
                  }
                }
              }
            }
          },
          responses: {
            '200': { description: 'Tailor verification status updated' }
          }
        }
      }
    }
  },
  apis: []
};

const swaggerSpec = swaggerJsdoc(options);

export function setupSwagger(app: Express) {
  // Serve Swagger UI documentation
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, {
    customCss: '.swagger-ui .topbar { display: none }',
    customSiteTitle: 'SakhiSilai API Docs'
  }));

  // JSON format endpoint
  app.get('/api-docs.json', (_req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(swaggerSpec);
  });
}
