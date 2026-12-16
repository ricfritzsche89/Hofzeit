import test from "node:test";
import assert from "node:assert/strict";
import { isValidOwnPin } from "../supabase/functions/hofzeit-access/pin-policy.js";
test("Eigene PIN erlaubt vier bis zwölf Ziffern einschließlich führender Nullen", () => {
  for (const pin of ["5678", "0042", "987654", "123456789012"])
    assert.equal(isValidOwnPin(pin), true, pin);
  for (const pin of ["", "123", "1234", "12ab", " 5678", "1234567890123"])
    assert.equal(isValidOwnPin(pin), false, pin);
});
