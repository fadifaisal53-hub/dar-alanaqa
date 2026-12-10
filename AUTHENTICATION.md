# Authentication

Register: POST /v1/auth/register. Login: POST /v1/auth/login. Returns JWT (HS256).

Token claims: sub, iss, aud. Validation enforces issuer and audience from env (NEXUS_JWT_ISSUER, NEXUS_JWT_AUDIENCE). Algorithm allowlist: HS256 only.

Production requires NEXUS_JWT_SECRET (strong random). Development uses default dev secret.