import { describe, expect, it } from "vitest";
import { describeStandard, validateStandard } from "@/lib/rules/standards";

const weight = { attribute: "Weight", target: 120, tolerance: 5, unit: "g" };

describe("measurable standards", () => {
  it("accepts a complete standard and describes it", () => {
    expect(validateStandard(weight, [])).toBeUndefined();
    expect(describeStandard(weight)).toBe("Weight 120 g ± 5");
  });

  it("refuses a missing name, unit or a negative tolerance", () => {
    expect(validateStandard({ ...weight, attribute: " " }, [])).toMatch(/Name what is measured/);
    expect(validateStandard({ ...weight, unit: "" }, [])).toMatch(/unit/);
    expect(validateStandard({ ...weight, tolerance: -1 }, [])).toMatch(/Tolerance/);
  });

  it("refuses a second standard for the same thing", () => {
    expect(validateStandard({ ...weight, attribute: "weight " }, [weight])).toMatch(/already a standard/);
  });
});
