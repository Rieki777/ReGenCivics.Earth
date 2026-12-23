export interface AddressAnswer {
  name: string;
  countedAs?: string;
  refused?: boolean;
  error?: string;
}
export function problems(answers: AddressAnswer[]): string[];
