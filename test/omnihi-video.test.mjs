import assert from "node:assert/strict";
import test from "node:test";
import {
  buildOmniHiVideoRequest,
  isOmniHiMediaBase,
  omniHiVideoJobUrl,
  omniHiVideoSubmitUrl,
} from "../src-0811/engine/lib/omnihi-video.mjs";

test("OmniHi Seedance adapter uses the current jobs contract", () => {
  const base = "https://api.omnihi.ai/media/v1";
  assert.equal(isOmniHiMediaBase(base), true);
  assert.equal(isOmniHiMediaBase("http://127.0.0.1:3210/media/v1", "omnihi_media"), true);
  assert.equal(omniHiVideoSubmitUrl(base), `${base}/videos/generations`);
  assert.equal(omniHiVideoJobUrl(base, "job 1"), `${base}/jobs/job%201`);
  assert.deepEqual(buildOmniHiVideoRequest({
    model: "seedance/seedance-2.0-fast",
    prompt: "paper boat",
    duration: 4,
    resolution: "480p",
    aspectRatio: "9:16",
    generateAudio: false,
  }), {
    model: "seedance/seedance-2.0-fast",
    input: { prompt: "paper boat" },
    parameters: {
      mode: "t2v",
      duration: 4,
      resolution: "480p",
      aspect_ratio: "9:16",
      generate_audio: false,
    },
  });
});

test("OmniHi adapter maps first/last frames to the documented input fields", () => {
  const body = buildOmniHiVideoRequest({
    model: "seedance/seedance-2.0-fast",
    prompt: "move",
    duration: 5,
    resolution: "720p",
    aspectRatio: "16:9",
    generateAudio: true,
    firstImage: "https://assets.example/first.png",
    lastImage: "https://assets.example/last.png",
  });
  assert.equal(body.parameters.mode, "i2v_first_last_frame");
  assert.equal(body.input.image_url, "https://assets.example/first.png");
  assert.equal(body.input.end_image_url, "https://assets.example/last.png");
});
