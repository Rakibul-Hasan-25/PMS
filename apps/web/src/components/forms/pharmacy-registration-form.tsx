
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  useForm,
  type UseFormRegisterReturn,
} from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LoaderCircle,
} from "lucide-react";
import { toast } from "sonner";

import { apiRequest } from "@/lib/api/client";
import { getApiErrorMessage } from "@/lib/api/handle-api-error";
import { pharmacyRegistrationSchema } from "@/lib/validations/pharmacy-registration";

type FormInput = z.input<typeof pharmacyRegistrationSchema>;
type FormOutput = z.output<typeof pharmacyRegistrationSchema>;

type RegistrationResponse = {
  success: true;
  message: string;
  owner: {
    id: string;
    name: string;
    email: string;
  };
  pharmacy: {
    pharmacyId: string;
    pharmacyName: string;
    registrationStatus: string;
  };
};

type FieldProps = {
  label: string;
  registration: UseFormRegisterReturn;
  error?: string;
  type?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  autoComplete?: string;
};

function InputField({
  label,
  registration,
  error,
  type = "text",
  placeholder,
  required = false,
  disabled = false,
  autoComplete,
}: FieldProps) {
  const [visible, setVisible] = useState(false);
  const isPassword = type === "password";
  const inputType = isPassword && visible ? "text" : type;

  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>

      <div className="relative">
        <input
          {...registration}
          type={inputType}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          className={`h-11 w-full rounded-lg border bg-white px-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-100 ${
            error
              ? "border-red-400 focus:border-red-500 focus:ring-red-100"
              : "border-slate-300 focus:border-emerald-500 focus:ring-emerald-100"
          } ${isPassword ? "pr-11" : ""}`}
        />

        {isPassword && (
          <button
            type="button"
            onClick={() => setVisible((current) => !current)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700"
            aria-label={visible ? "Hide password" : "Show password"}
          >
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

type SelectFieldProps = {
  label: string;
  registration: UseFormRegisterReturn;
  error?: string;
  required?: boolean;
  options: { label: string; value: string }[];
  disabled?: boolean;
};

function SelectField({
  label,
  registration,
  error,
  required = false,
  options,
  disabled = false,
}: SelectFieldProps) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-slate-700">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>

      <select
        {...registration}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        className={`h-11 w-full rounded-lg border bg-white px-3 text-sm text-slate-900 outline-none transition focus:ring-2 disabled:cursor-not-allowed disabled:bg-slate-100 ${
          error
            ? "border-red-400 focus:border-red-500 focus:ring-red-100"
            : "border-slate-300 focus:border-emerald-500 focus:ring-emerald-100"
        }`}
      >
        <option value="">Select an option</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>

      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

type CheckboxFieldProps = {
  label: string;
  registration: UseFormRegisterReturn;
};

function CheckboxField({ label, registration }: CheckboxFieldProps) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700 hover:border-emerald-300">
      <input
        {...registration}
        type="checkbox"
        className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
      />
      <span>{label}</span>
    </label>
  );
}

function SectionHeading({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="mb-5">
      <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
      {description && (
        <p className="mt-1 text-sm text-slate-500">{description}</p>
      )}
    </div>
  );
}

export function PharmacyRegistrationForm() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    trigger,
    formState: { errors },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(pharmacyRegistrationSchema),
    mode: "onTouched",
    defaultValues: {
      owner: {
        name: "",
        email: "",
        password: "",
        mobileNumber: "",
        residentialAddress: "",
        nationalId: "",
        tin: "",
      },
      pharmacy: {
        pharmacyName: "",
        legalBusinessName: "",
        businessEntityType: undefined,
        outletType: undefined,
        businessPhone: "",
        alternatePhone: "",
        businessEmail: "",
        website: "",
        addressLine1: "",
        addressLine2: "",
        locality: "",
        postOffice: "",
        postalCode: "",
        upazila: "",
        district: "",
        division: "",
        tradeLicenseNumber: "",
        tradeLicenseIssuingAuthority: "",
        tradeLicenseIssueDate: "",
        tradeLicenseExpiryDate: "",
        drugLicenseNumber: "",
        drugLicenseIssueDate: "",
        drugLicenseExpiryDate: "",
        drugLicenseIssuingOffice: "",
        accreditationStatus: undefined,
        accreditationCertificateNumber: "",
        accreditationValidUntil: "",
        premisesOwnershipType: undefined,
        premisesLeaseExpiryDate: "",
        premisesAreaSqft: "",
        hasAirConditioning: false,
        hasPharmacyGradeRefrigerator: false,
        hasTemperatureMonitoring: false,
        hasMedicineShelving: false,
        hasCounsellingArea: false,
      },
      pharmacistInCharge: {
        fullName: "",
        pcbRegistrationNumber: "",
        pcbRegistrationGrade: undefined,
        registrationValidFrom: "",
        registrationValidUntil: "",
        mobileNumber: "",
        email: "",
      },
    },
  });

  const onSubmit = async (values: FormOutput) => {
    setSubmitting(true);

    try {
      const response = await apiRequest<RegistrationResponse>(
        "/api/registration/pharmacy",
        {
          method: "POST",
          body: values,
        },
      );

      if (!response.success) {
        throw new Error("Pharmacy registration could not be completed.");
      }

      toast.success("Pharmacy registered successfully.", {
        description: "You can now sign in using the owner's account.",
      });

      router.replace("/login");
    } catch (error) {
      toast.error("Registration failed", {
        description: getApiErrorMessage(error),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const goNext = async () => {
    const fieldsByStep = [
      [
        "owner.name",
        "owner.email",
        "owner.password",
        "owner.mobileNumber",
        "owner.residentialAddress",
        "owner.nationalId",
        "owner.tin",
      ],
      [
        "pharmacy.pharmacyName",
        "pharmacy.legalBusinessName",
        "pharmacy.businessEntityType",
        "pharmacy.outletType",
        "pharmacy.businessPhone",
        "pharmacy.alternatePhone",
        "pharmacy.businessEmail",
        "pharmacy.website",
        "pharmacy.addressLine1",
        "pharmacy.addressLine2",
        "pharmacy.locality",
        "pharmacy.postOffice",
        "pharmacy.postalCode",
        "pharmacy.upazila",
        "pharmacy.district",
        "pharmacy.division",
        "pharmacy.tradeLicenseNumber",
        "pharmacy.tradeLicenseIssuingAuthority",
        "pharmacy.tradeLicenseIssueDate",
        "pharmacy.tradeLicenseExpiryDate",
        "pharmacy.drugLicenseNumber",
        "pharmacy.drugLicenseIssueDate",
        "pharmacy.drugLicenseExpiryDate",
        "pharmacy.drugLicenseIssuingOffice",
        "pharmacy.accreditationStatus",
        "pharmacy.accreditationCertificateNumber",
        "pharmacy.accreditationValidUntil",
        "pharmacy.premisesOwnershipType",
        "pharmacy.premisesLeaseExpiryDate",
        "pharmacy.premisesAreaSqft",
      ],
    ] as const;

    const valid = await trigger(fieldsByStep[step] as never, {
      shouldFocus: true,
    });

    if (valid) {
      setStep((current) => Math.min(current + 1, 2));
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const goBack = () => {
    setStep((current) => Math.max(current - 1, 0));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const ownerErrors = errors.owner;
  const pharmacyErrors = errors.pharmacy;
  const pharmacistErrors = errors.pharmacistInCharge;

  const stepTitles = [
    "Owner information",
    "Pharmacy information",
    "Pharmacist information",
  ];

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-7">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          {stepTitles.map((title, index) => (
            <div key={title} className="flex flex-1 flex-col gap-2">
              <div
                className={`h-1.5 rounded-full ${
                  index <= step ? "bg-emerald-600" : "bg-slate-200"
                }`}
              />
              <span
                className={`text-xs font-medium ${
                  index === step ? "text-emerald-700" : "text-slate-500"
                }`}
              >
                {index + 1}. {title}
              </span>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          Fields marked with <span className="text-red-500">*</span> are
          required.
        </p>
      </div>

      {step === 0 && (
        <section className="space-y-5">
          <SectionHeading
            title="Owner information"
            description="Create the primary owner account for this pharmacy."
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="Owner's full name"
              registration={register("owner.name")}
              error={ownerErrors?.name?.message}
              required
              autoComplete="name"
            />
            <InputField
              label="Email address"
              registration={register("owner.email")}
              error={ownerErrors?.email?.message}
              type="email"
              required
              autoComplete="email"
            />
            <InputField
              label="Password"
              registration={register("owner.password")}
              error={ownerErrors?.password?.message}
              type="password"
              required
              autoComplete="new-password"
              placeholder="At least 10 characters"
            />
            <InputField
              label="Mobile number"
              registration={register("owner.mobileNumber")}
              error={ownerErrors?.mobileNumber?.message}
              required
              autoComplete="tel"
              placeholder="+880..."
            />
            <div className="sm:col-span-2">
              <InputField
                label="Residential address"
                registration={register("owner.residentialAddress")}
                error={ownerErrors?.residentialAddress?.message}
                required
                autoComplete="street-address"
              />
            </div>
            <InputField
              label="National ID number"
              registration={register("owner.nationalId")}
              error={ownerErrors?.nationalId?.message}
              required
            />
            <InputField
              label="TIN (optional)"
              registration={register("owner.tin")}
              error={ownerErrors?.tin?.message}
            />
          </div>
        </section>
      )}

      {step === 1 && (
        <section className="space-y-7">
          <div>
            <SectionHeading
              title="Pharmacy information"
              description="Enter the pharmacy's business and contact details."
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <InputField
                label="Pharmacy name"
                registration={register("pharmacy.pharmacyName")}
                error={pharmacyErrors?.pharmacyName?.message}
                required
              />
              <InputField
                label="Legal business name"
                registration={register("pharmacy.legalBusinessName")}
                error={pharmacyErrors?.legalBusinessName?.message}
              />
              <SelectField
                label="Business entity type"
                registration={register("pharmacy.businessEntityType")}
                error={pharmacyErrors?.businessEntityType?.message}
                required
                options={[
                  { label: "Sole proprietorship", value: "SOLE_PROPRIETORSHIP" },
                  { label: "Partnership", value: "PARTNERSHIP" },
                  {
                    label: "Private limited company",
                    value: "PRIVATE_LIMITED_COMPANY",
                  },
                  {
                    label: "Public limited company",
                    value: "PUBLIC_LIMITED_COMPANY",
                  },
                  { label: "Other", value: "OTHER" },
                ]}
              />
              <SelectField
                label="Outlet type"
                registration={register("pharmacy.outletType")}
                error={pharmacyErrors?.outletType?.message}
                required
                options={[
                  { label: "Retail pharmacy", value: "RETAIL_PHARMACY" },
                  { label: "Model pharmacy", value: "MODEL_PHARMACY" },
                  {
                    label: "Model medicine shop",
                    value: "MODEL_MEDICINE_SHOP",
                  },
                  { label: "Other", value: "OTHER" },
                ]}
              />
              <InputField
                label="Business phone"
                registration={register("pharmacy.businessPhone")}
                error={pharmacyErrors?.businessPhone?.message}
                required
              />
              <InputField
                label="Alternate phone"
                registration={register("pharmacy.alternatePhone")}
                error={pharmacyErrors?.alternatePhone?.message}
              />
              <InputField
                label="Business email"
                registration={register("pharmacy.businessEmail")}
                error={pharmacyErrors?.businessEmail?.message}
                type="email"
              />
              <InputField
                label="Website"
                registration={register("pharmacy.website")}
                error={pharmacyErrors?.website?.message}
                placeholder="https://example.com"
              />
            </div>
          </div>

          <div>
            <SectionHeading
              title="Pharmacy address"
              description="Enter the location of the pharmacy outlet."
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <InputField
                  label="Address line 1"
                  registration={register("pharmacy.addressLine1")}
                  error={pharmacyErrors?.addressLine1?.message}
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <InputField
                  label="Address line 2"
                  registration={register("pharmacy.addressLine2")}
                  error={pharmacyErrors?.addressLine2?.message}
                />
              </div>
              <InputField
                label="Locality"
                registration={register("pharmacy.locality")}
                error={pharmacyErrors?.locality?.message}
              />
              <InputField
                label="Post office"
                registration={register("pharmacy.postOffice")}
                error={pharmacyErrors?.postOffice?.message}
              />
              <InputField
                label="Postal code"
                registration={register("pharmacy.postalCode")}
                error={pharmacyErrors?.postalCode?.message}
              />
              <InputField
                label="Upazila"
                registration={register("pharmacy.upazila")}
                error={pharmacyErrors?.upazila?.message}
                required
              />
              <InputField
                label="District"
                registration={register("pharmacy.district")}
                error={pharmacyErrors?.district?.message}
                required
              />
              <InputField
                label="Division"
                registration={register("pharmacy.division")}
                error={pharmacyErrors?.division?.message}
                required
              />
            </div>
          </div>

          <div>
            <SectionHeading
              title="Trade licence"
              description="These details are optional during registration."
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <InputField
                label="Trade licence number"
                registration={register("pharmacy.tradeLicenseNumber")}
                error={pharmacyErrors?.tradeLicenseNumber?.message}
              />
              <InputField
                label="Issuing authority"
                registration={register(
                  "pharmacy.tradeLicenseIssuingAuthority",
                )}
                error={pharmacyErrors?.tradeLicenseIssuingAuthority?.message}
              />
              <InputField
                label="Issue date"
                type="date"
                registration={register("pharmacy.tradeLicenseIssueDate")}
                error={pharmacyErrors?.tradeLicenseIssueDate?.message}
              />
              <InputField
                label="Expiry date"
                type="date"
                registration={register("pharmacy.tradeLicenseExpiryDate")}
                error={pharmacyErrors?.tradeLicenseExpiryDate?.message}
              />
            </div>
          </div>

          <div>
            <SectionHeading
              title="Drug licence"
              description="Provide the drug licence information if available."
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <InputField
                label="Drug licence number"
                registration={register("pharmacy.drugLicenseNumber")}
                error={pharmacyErrors?.drugLicenseNumber?.message}
              />
              <InputField
                label="Issuing office"
                registration={register("pharmacy.drugLicenseIssuingOffice")}
                error={pharmacyErrors?.drugLicenseIssuingOffice?.message}
              />
              <InputField
                label="Issue date"
                type="date"
                registration={register("pharmacy.drugLicenseIssueDate")}
                error={pharmacyErrors?.drugLicenseIssueDate?.message}
              />
              <InputField
                label="Expiry date"
                type="date"
                registration={register("pharmacy.drugLicenseExpiryDate")}
                error={pharmacyErrors?.drugLicenseExpiryDate?.message}
              />
            </div>
          </div>

          <div>
            <SectionHeading
              title="Accreditation"
              description="Select the current accreditation status."
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Accreditation status"
                registration={register("pharmacy.accreditationStatus")}
                error={pharmacyErrors?.accreditationStatus?.message}
                required
                options={[
                  { label: "Not applied", value: "NOT_APPLIED" },
                  { label: "Applied", value: "APPLIED" },
                  { label: "Accredited", value: "ACCREDITED" },
                  { label: "Expired", value: "EXPIRED" },
                  { label: "Not applicable", value: "NOT_APPLICABLE" },
                ]}
              />
              <InputField
                label="Certificate number"
                registration={register(
                  "pharmacy.accreditationCertificateNumber",
                )}
                error={pharmacyErrors?.accreditationCertificateNumber?.message}
              />
              <InputField
                label="Valid until"
                type="date"
                registration={register("pharmacy.accreditationValidUntil")}
                error={pharmacyErrors?.accreditationValidUntil?.message}
              />
            </div>
          </div>

          <div>
            <SectionHeading
              title="Premises information"
              description="Describe the pharmacy premises."
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField
                label="Premises ownership"
                registration={register("pharmacy.premisesOwnershipType")}
                error={pharmacyErrors?.premisesOwnershipType?.message}
                required
                options={[
                  { label: "Owned", value: "OWNED" },
                  { label: "Rented", value: "RENTED" },
                  { label: "Leased", value: "LEASED" },
                  { label: "Other", value: "OTHER" },
                ]}
              />
              <InputField
                label="Lease expiry date"
                type="date"
                registration={register("pharmacy.premisesLeaseExpiryDate")}
                error={pharmacyErrors?.premisesLeaseExpiryDate?.message}
              />
              <InputField
                label="Premises area (square feet)"
                type="number"
                registration={register("pharmacy.premisesAreaSqft")}
                error={pharmacyErrors?.premisesAreaSqft?.message}
                placeholder="e.g. 500"
              />
            </div>
          </div>

          <div>
            <SectionHeading
              title="Available facilities"
              description="Select the facilities currently available."
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <CheckboxField
                label="Air conditioning"
                registration={register("pharmacy.hasAirConditioning")}
              />
              <CheckboxField
                label="Pharmacy-grade refrigerator"
                registration={register(
                  "pharmacy.hasPharmacyGradeRefrigerator",
                )}
              />
              <CheckboxField
                label="Temperature monitoring"
                registration={register("pharmacy.hasTemperatureMonitoring")}
              />
              <CheckboxField
                label="Medicine shelving"
                registration={register("pharmacy.hasMedicineShelving")}
              />
              <CheckboxField
                label="Counselling area"
                registration={register("pharmacy.hasCounsellingArea")}
              />
            </div>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="space-y-5">
          <SectionHeading
            title="Pharmacist-in-charge information"
            description="Enter the details of the pharmacist responsible for this pharmacy."
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              label="Full name"
              registration={register("pharmacistInCharge.fullName")}
              error={pharmacistErrors?.fullName?.message}
              required
            />
            <InputField
              label="PCB registration number"
              registration={register(
                "pharmacistInCharge.pcbRegistrationNumber",
              )}
              error={pharmacistErrors?.pcbRegistrationNumber?.message}
              required
            />
            <SelectField
              label="PCB registration grade"
              registration={register(
                "pharmacistInCharge.pcbRegistrationGrade",
              )}
              error={pharmacistErrors?.pcbRegistrationGrade?.message}
              required
              options={[
                { label: "Grade A", value: "A" },
                { label: "Grade B", value: "B" },
                { label: "Grade C", value: "C" },
              ]}
            />
            <InputField
              label="Mobile number"
              registration={register("pharmacistInCharge.mobileNumber")}
              error={pharmacistErrors?.mobileNumber?.message}
            />
            <InputField
              label="Email address"
              type="email"
              registration={register("pharmacistInCharge.email")}
              error={pharmacistErrors?.email?.message}
            />
            <InputField
              label="Registration valid from"
              type="date"
              registration={register(
                "pharmacistInCharge.registrationValidFrom",
              )}
              error={pharmacistErrors?.registrationValidFrom?.message}
            />
            <InputField
              label="Registration valid until"
              type="date"
              registration={register(
                "pharmacistInCharge.registrationValidUntil",
              )}
              error={pharmacistErrors?.registrationValidUntil?.message}
            />
          </div>

          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            Please review the information before submitting. The owner
            account will be created using the email and password entered in
            the first step.
          </div>
        </section>
      )}

      <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-between">
        {step > 0 ? (
          <button
            type="button"
            onClick={goBack}
            disabled={submitting}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 px-5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <ArrowLeft size={16} />
            Back
          </button>
        ) : (
          <div />
        )}

        {step < 2 ? (
          <button
            type="button"
            onClick={goNext}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 text-sm font-semibold text-white transition hover:bg-emerald-700"
          >
            Continue
            <ArrowRight size={16} />
          </button>
        ) : (
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-6 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <>
                <LoaderCircle size={17} className="animate-spin" />
                Registering...
              </>
            ) : (
              <>
                <Check size={17} />
                Register pharmacy
              </>
            )}
          </button>
        )}
      </div>
    </form>
  );
}
