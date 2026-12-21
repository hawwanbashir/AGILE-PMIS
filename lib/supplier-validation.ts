export type SupplierInput = {
  supplierCode: string;
  name: string;
  registrationNumber: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  category: string | null;
};

const optionalText = (value: unknown, max: number): string | null | undefined => {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const normalized = value.trim();
  if (!normalized || normalized.length > max) return undefined;
  return normalized;
};

export function validateSupplierInput(value: unknown):
  | { ok: true; value: SupplierInput }
  | { ok: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "A valid supplier object is required." };
  }

  const body = value as Record<string, unknown>;
  const supplierCode = optionalText(body.supplierCode, 60);
  const name = optionalText(body.name, 200);
  const registrationNumber = optionalText(body.registrationNumber, 100);
  const email = optionalText(body.email, 200);
  const phone = optionalText(body.phone, 50);
  const address = optionalText(body.address, 500);
  const category = optionalText(body.category, 120);

  if (!supplierCode || !name) {
    return { ok: false, error: "Supplier code and name are required and must be within the allowed lengths." };
  }
  if (
    registrationNumber === undefined ||
    email === undefined ||
    phone === undefined ||
    address === undefined ||
    category === undefined
  ) {
    return { ok: false, error: "One or more optional supplier fields are invalid or too long." };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Enter a valid supplier email address." };
  }

  return {
    ok: true,
    value: { supplierCode, name, registrationNumber, email, phone, address, category },
  };
}
