import type { Form } from "./form.ts";

const FIELDS: [keyof Form, string, string, string][] = [
  ["tenantName", "Name on the lease", "text", "Jordan Lee"],
  ["address", "Address with unit, city and ZIP", "text", "123 Main Street, Apt 204, Dallas, TX 75201"],
  ["minLiability", "Minimum liability coverage", "text", "$100,000"],
  ["interestedParty", "Interested party (optional)", "text", "Your apartment company"],
  ["activeOn", "Must be active on", "date", ""],
  ["leaseEnds", "Lease ends on", "date", ""],
];

interface Props {
  form: Form;
  errors: Partial<Record<keyof Form, string>>;
  onChange: (form: Form) => void;
}

export function RequirementFields({ form, errors, onChange }: Props) {
  return (
    <div className="fields">
      {FIELDS.map(([key, label, type, placeholder]) => (
        <label key={key}>
          {label}
          <input
            type={type}
            value={form[key]}
            placeholder={placeholder}
            aria-invalid={Boolean(errors[key])}
            onChange={(e) => onChange({ ...form, [key]: e.target.value })}
          />
          {errors[key] && <small className="error">{errors[key]}</small>}
        </label>
      ))}
    </div>
  );
}
