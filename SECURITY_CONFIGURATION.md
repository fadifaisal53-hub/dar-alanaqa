# Security Configuration

Env vars:
- NEXUS_ENV=development|production
- NEXUS_JWT_SECRET
- NEXUS_JWT_ISSUER
- NEXUS_JWT_AUDIENCE
- NEXUS_JWT_EXPIRATION (not yet enforced)
- NEXUS_STORAGE_BACKEND
- NEXUS_DATABASE_URL

Production fails closed if auth config missing. CORS and rate limits not yet implemented.