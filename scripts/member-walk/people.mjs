/**
 * The invented people. Nobody here exists: every address ends in .example,
 * which can never belong to anyone (RFC 2606). seed.ts puts them in the
 * walk's own database, and the walks sign in as four of them.
 */
const person = (id, name, handle, more = {}) => ({
  id,
  name,
  handle,
  email: `${handle}@meadow.example`,
  openId: `email:${handle}@meadow.example`,
  role: "user",
  daysAgo: 120,
  ...more,
});

export const PEOPLE = {
  admin: person(9001, "Ines Falk", "ines-falk", { role: "superadmin", daysAgo: 400 }),
  member: person(9002, "Mara Lindqvist", "mara-lindqvist"),
  steward: person(9003, "Tomas Okoro", "tomas-okoro", { daysAgo: 200 }),
  neighbour: person(9004, "Lena Brandt", "lena-brandt"),
  baker: person(9005, "Joao Pereira", "joao-pereira"),
  // Signed up with a link in an email, so her account has no name. The one she
  // chose in her profile is what people see.
  teacher: person(9006, "Aiko Mori", "aiko-mori", { accountName: null }),
  applicant: person(9007, "Ruth Adeyemi", "ruth-adeyemi", { daysAgo: 40 }),
};

/** Signs up during the visitor's walk; not in the database before it. */
export const VISITOR = { name: "Noor", email: "noor@meadow.example" };
