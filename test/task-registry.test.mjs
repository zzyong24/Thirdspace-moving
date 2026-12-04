import test from "node:test";
import assert from "node:assert/strict";

import { applyRelayPricing, validateVideoRequest } from "../src-0811/engine/lib/task-registry.mjs";

test("OmniHi Seedance 2.0 Fast accepts the Growth-priced 5s 480p contract", () => {
  applyRelayPricing([{
    model_name: "seedance/seedance-2.0-fast",
    tags: "视频生成,按秒计费",
    model_price: 0.372,
    supported_endpoint_types: ["video"],
  }]);

  const result = validateVideoRequest("seedance/seedance-2.0-fast", {
    seconds: 5,
    resolution: "480p",
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.info.caps.resolutions, ["480p"]);
});

test("OmniHi Seedance 2.0 Fast still rejects resolutions outside its approved contract", () => {
  const result = validateVideoRequest("seedance/seedance-2.0-fast", {
    seconds: 5,
    resolution: "720p",
  });

  assert.equal(result.ok, false);
  assert.match(result.errors.join("\n"), /分辨率只支持 480p/);
});
