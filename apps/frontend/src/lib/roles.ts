export const isCustomerRole = (role?: string | null): boolean =>
  role === "USER" || role === "END_USER";

export const formatRoleLabel = (role?: string | null): string => {
  if (!role) return "";
  if (role === "USER") return "Customer";
  if (role === "END_USER") return "Subscriber";
  return role.replace(/_/g, " ");
};
