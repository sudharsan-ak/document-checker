// The requirements form: what is typed, and whether it is complete.
import { parseAddress } from "../checks/checks.ts";
import type { Requirements } from "../checks/types.ts";

export interface Form {
  tenantName: string;
  address: string;
  minLiability: string;
  activeOn: string;
  leaseEnds: string;
  interestedParty: string;
}

export const EMPTY: Form = {
  tenantName: "",
  address: "",
  minLiability: "",
  activeOn: "",
  leaseEnds: "",
  interestedParty: "",
};

export const toAmount = (text: string) => Number(text.replace(/[$,\s]/g, ""));

export const toRequirements = (form: Form): Requirements => ({ ...form, minLiability: toAmount(form.minLiability) });

export function formErrors(form: Form): Partial<Record<keyof Form, string>> {
  const errors: Partial<Record<keyof Form, string>> = {};
  const address = parseAddress(form.address);
  if (!form.tenantName.trim()) errors.tenantName = "Enter the name on the lease.";
  if (!address.number || !address.hasCity || !address.zip) {
    errors.address = "Include street number, city and ZIP, with commas. Example: 123 Main Street, Apt 204, Dallas, TX 75201";
  }
  if (!(toAmount(form.minLiability) > 0)) errors.minLiability = "Enter an amount, such as 100000.";
  if (!form.activeOn) errors.activeOn = "Choose a date.";
  if (!form.leaseEnds) errors.leaseEnds = "Choose a date.";
  return errors;
}
