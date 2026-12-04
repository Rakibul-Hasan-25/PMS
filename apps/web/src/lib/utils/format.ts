export function formatDate(
    value: string | Date,
    locale = "en-GB",
  ): string {
    return new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(value));
  }
  
  export function formatDateTime(
    value: string | Date,
    locale = "en-GB",
  ): string {
    return new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  }
  
  export function formatCurrency(
    amount: number,
    currency = "BDT",
    locale = "en-BD",
  ): string {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(amount);
  }