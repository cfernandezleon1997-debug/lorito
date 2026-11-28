import test from "node:test";
import assert from "node:assert/strict";
import { addDays, diffDays, isoWeekId } from "../../js/core/dates.js";

test("la semana ISO empieza el lunes y puede cambiar de año", () => {
  assert.equal(isoWeekId("2021-01-01"), "2020-W53");
  assert.equal(isoWeekId("2021-01-04"), "2021-W01");
  assert.equal(isoWeekId("2018-12-31"), "2019-W01");
  assert.equal(isoWeekId("2026-11-27"), "2026-W48");
});

test("las diferencias son de calendario y conservan el signo", () => {
  assert.equal(diffDays("2024-03-11", "2024-03-09"), 2);
  assert.equal(diffDays("2024-02-28", "2024-03-01"), -2);
  assert.equal(addDays("2024-02-28", 1), "2024-02-29");
  assert.equal(addDays("2026-01-01", -1), "2025-12-31");
});
