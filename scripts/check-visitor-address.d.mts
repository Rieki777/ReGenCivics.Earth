export interface AddressAnswer {
  name: string;
  countedAs?: string;
  received?: Record<string, string | null>;
  throughCloudflare?: boolean;
  refused?: boolean;
  error?: string;
}
export function network(address: string | null | undefined): string | undefined;
export function problems(answers: AddressAnswer[]): string[];
