/** Active organization id, set by AuthContext; injected into direct Supabase inserts. */
let organizationId: string | null = null;
export const setTenantOrgId = (id: string | null) => {
  organizationId = id;
};
export const getTenantOrgId = () => organizationId;
