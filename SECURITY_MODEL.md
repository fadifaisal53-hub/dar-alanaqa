# Security Model

NEXUS uses JWT bearer tokens for authentication. Passwords are hashed with PBKDF2 (100k iterations) and compared in constant time.

Roles: USER and ADMIN. Registration always assigns USER. Role changes are server-side only.

Every user-owned resource is scoped by owner_id. Child resources inherit parent ownership.

Production mode (NEXUS_ENV=production) requires authentication for all private APIs. Development mode allows optional auth for legacy tests.