import { ContactModel, CONTACT_EMAIL_INDEX, CONTACT_PHONE_INDEX } from "./Contact";

/**
 * Regression: the per-owner phone/email unique indexes used to be `sparse`.
 * On a compound index that still indexes contacts with no phone (as null), so
 * adding a second email-only person failed with E11000. They must be partial
 * indexes that only cover real string values.
 */
describe("Contact unique indexes", () => {
  const indexes = ContactModel.schema.indexes() as [Record<string, number>, Record<string, any>][];
  const byName = (name: string) => indexes.find(([, options]) => options.name === name);

  it.each([
    [CONTACT_PHONE_INDEX, "normalizedPhone"],
    [CONTACT_EMAIL_INDEX, "normalizedEmail"],
  ])("%s is unique only over contacts that have a %s", (name, field) => {
    const index = byName(name);
    expect(index).toBeDefined();
    const [keys, options] = index!;
    expect(keys).toEqual({ ownerUserId: 1, [field]: 1 });
    expect(options.unique).toBe(true);
    expect(options.sparse).toBeUndefined();
    expect(options.partialFilterExpression).toEqual({ [field]: { $type: "string" } });
  });

  it("has no other unique index on phone or email", () => {
    const unique = indexes.filter(([, options]) => options.unique).map(([, options]) => options.name);
    expect(unique.sort()).toEqual([CONTACT_EMAIL_INDEX, CONTACT_PHONE_INDEX].sort());
  });
});
