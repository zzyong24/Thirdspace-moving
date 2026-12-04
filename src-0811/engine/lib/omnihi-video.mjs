export function isOmniHiMediaBase(base, apiFormat = "") {
  if (String(apiFormat || "").trim().toLowerCase() === "omnihi_media") return true;
  try {
    const url = new URL(String(base || ""));
    return url.hostname.toLowerCase() === "api.omnihi.ai"
      && url.pathname.replace(/\/+$/, "") === "/media/v1";
  } catch {
    return false;
  }
}

function omniHiMode(mode, { images = [], firstImage = "", lastImage = "", videos = [] } = {}) {
  if (videos.length) return "multi_ref_vid";
  if (images.length > 1) return "multi_ref";
  if (lastImage && (firstImage || images.length)) return "i2v_first_last_frame";
  if (firstImage || images.length) return "i2v_first_frame";
  return mode === "text2video" ? "t2v" : mode;
}

export function buildOmniHiVideoRequest({
  model,
  prompt,
  duration,
  resolution,
  aspectRatio,
  generateAudio,
  images = [],
  firstImage = "",
  lastImage = "",
  videos = [],
  audios = [],
}) {
  const input = { prompt };
  const first = firstImage || images[0] || "";
  if (first) input.image_url = first;
  if (lastImage) input.end_image_url = lastImage;
  if (images.length > 1) input.reference_images = images;
  if (videos.length) input.reference_videos = videos;
  if (audios.length) input.reference_audios = audios;
  return {
    model,
    input,
    parameters: {
      mode: omniHiMode("text2video", { images, firstImage, lastImage, videos }),
      duration,
      resolution,
      aspect_ratio: aspectRatio,
      generate_audio: generateAudio === true,
    },
  };
}

export function omniHiVideoSubmitUrl(base) {
  return `${String(base || "").replace(/\/+$/, "")}/videos/generations`;
}

export function omniHiVideoJobUrl(base, taskId) {
  return `${String(base || "").replace(/\/+$/, "")}/jobs/${encodeURIComponent(taskId)}`;
}
