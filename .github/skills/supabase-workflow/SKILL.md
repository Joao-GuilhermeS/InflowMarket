---
name: supabase-workflow
description: Safely change InflowMarket Supabase schema, SQL, RLS, authentication, or data access. Use for migrations, policies, RPCs, tenant isolation, and Supabase client/service changes.
---

# Supabase workflow for InflowMarket

1. Read the relevant migration, policy, service, and SQL tests before changing behavior. Follow the established tenant and authorization model.
2. Put schema changes in a new, narrowly scoped migration; do not rewrite applied migrations. Preserve backward compatibility where existing clients depend on it.
3. Enforce access in the database with least-privilege grants and RLS. Treat client-side checks as UX, never as authorization; avoid exposing service-role credentials.
4. Keep RPCs and transaction logic explicit about validation, ownership, and failure cases. Do not weaken existing policies to make a test pass.
5. Run the focused SQL test or frontend validation for the changed path and state clearly what was not exercised.
