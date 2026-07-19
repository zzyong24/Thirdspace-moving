#!/usr/bin/env python3
"""Submit Seedance 2.0 ecommerce video jobs through ShotFun OpenAPI."""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import urllib.parse
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import requests


STATUS_MAP = {
    "success": "completed",
    "succeeded": "completed",
    "completed": "completed",
    "done": "completed",
    "failed": "failed",
    "failure": "failed",
    "error": "failed",
    "cancelled": "failed",
    "canceled": "failed",
    "timeout": "failed",
    "pending": "processing",
    "processing": "processing",
    "running": "processing",
    "queued": "processing",
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prompt", action="append", default=[], help="Seedance prompt. May be repeated.")
    parser.add_argument("--prompt-file", help="JSON prompt file: list[str] or list[{prompt,title}].")
    parser.add_argument("--image", action="append", required=True, help="Reference image path or URL. May be repeated.")
    parser.add_argument("--aspect-ratio", default="9:16")
    parser.add_argument("--duration", type=int, default=15)
    parser.add_argument("--resolution", default="720p")
    parser.add_argument("--task-code", default="agent_r2v_sd2_volcengine_720p")
    parser.add_argument("--project-code", default=os.environ.get("SHOTFUN_PROJECT_CODE", "default"))
    parser.add_argument("--base-url", default=os.environ.get("SHOTFUN_BASE_URL", "https://open.shotfun.cn"))
    parser.add_argument("--api-key", default=os.environ.get("SHOTFUN_API_KEY"))
    parser.add_argument("--upload-path", default="ecommerce-video-agent/products")
    parser.add_argument("--output-dir", default="seedance_outputs")
    parser.add_argument(
        "--product-name",
        "--project-name",
        dest="product_name",
        default=(
            os.environ.get("SHOTFUN_PRODUCT_NAME")
            or os.environ.get("SHOTFUN_PROJECT_NAME")
            or Path.cwd().name
        ),
        help="Recognized product name used for downloaded video filenames. Defaults to SHOTFUN_PRODUCT_NAME, then SHOTFUN_PROJECT_NAME, then the current folder name.",
    )
    parser.add_argument("--poll", action="store_true", help="Poll until completion/failure.")
    parser.add_argument("--poll-interval", type=int, default=10)
    parser.add_argument("--timeout", type=int, default=1200)
    parser.add_argument(
        "--concurrency",
        type=int,
        default=int(os.environ.get("SEEDANCE_CONCURRENCY", 10)),
        help="Maximum concurrent video jobs. Use 1 for sequential execution.",
    )
    parser.add_argument("--no-audio", action="store_true")
    parser.add_argument("--dry-run", action="store_true", help="Print payloads without calling ShotFun.")
    return parser.parse_args()


def load_prompts(args: argparse.Namespace) -> list[dict]:
    prompts: list[dict] = [{"title": f"prompt-{index}", "prompt": prompt} for index, prompt in enumerate(args.prompt, 1)]
    if args.prompt_file:
        data = json.loads(Path(args.prompt_file).read_text(encoding="utf-8"))
        if isinstance(data, str):
            prompts.append({"title": "prompt-file", "prompt": data})
        elif isinstance(data, list):
            for index, item in enumerate(data, 1):
                if isinstance(item, str):
                    prompts.append({"title": f"prompt-{index}", "prompt": item})
                elif isinstance(item, dict) and item.get("prompt"):
                    prompts.append({"title": item.get("title") or item.get("name") or f"prompt-{index}", "prompt": item["prompt"]})
                else:
                    raise ValueError(f"Unsupported prompt item at index {index}: {item!r}")
        else:
            raise ValueError("--prompt-file must contain a string or a list")
    if not prompts:
        raise ValueError("provide --prompt or --prompt-file")
    return prompts


def is_url(value: str) -> bool:
    parsed = urllib.parse.urlparse(value)
    return parsed.scheme in {"http", "https"} and bool(parsed.netloc)


class ShotFunClient:
    def __init__(self, api_key: str, base_url: str, timeout: int):
        if not api_key:
            raise ValueError("SHOTFUN_API_KEY is required. Pass --api-key or set the environment variable.")
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def request_json(self, method: str, endpoint: str, **kwargs) -> dict:
        response = requests.request(
            method,
            f"{self.base_url}{endpoint}",
            headers={
                "X-Api-Key": self.api_key,
                "Accept": "application/json",
                "Content-Type": "application/json",
            },
            timeout=self.timeout,
            **kwargs,
        )
        return unwrap_response(response)

    def request_form(self, endpoint: str, files: dict, data: dict | None = None) -> dict:
        response = requests.request(
            "POST",
            f"{self.base_url}{endpoint}",
            headers={"X-Api-Key": self.api_key, "Accept": "application/json"},
            files=files,
            data=data,
            timeout=self.timeout,
        )
        return unwrap_response(response)

    def upload_file(self, path: Path, upload_path: str) -> str:
        with path.open("rb") as handle:
            payload = self.request_form(
                "/open-api/v1/file/upload",
                files={"file": (path.name, handle, guess_content_type(path))},
                data={"path": upload_path} if upload_path else None,
            )
        url = payload.get("url") or payload.get("data", {}).get("url")
        if not url:
            raise RuntimeError(f"ShotFun upload response missing url: {payload}")
        return url

    def create_task(self, project_code: str, task_code: str, input_params: dict) -> dict:
        return self.request_json(
            "POST",
            "/open-api/v1/task/create",
            json={
                "projectCode": project_code,
                "taskCode": task_code,
                "inputParams": input_params,
            },
        )

    def query_task(self, task_no: str) -> dict:
        return self.request_json("GET", f"/open-api/v1/task/query/{task_no}")


def unwrap_response(response: requests.Response) -> dict:
    response.raise_for_status()
    payload = response.json()
    code = payload.get("code")
    if code not in (None, 0, "0", 200, "200"):
        raise RuntimeError(payload.get("msg") or f"ShotFun API error: {payload}")
    data = payload.get("data")
    return data if isinstance(data, dict) else payload


def guess_content_type(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix in {".jpg", ".jpeg"}:
        return "image/jpeg"
    if suffix == ".png":
        return "image/png"
    if suffix == ".webp":
        return "image/webp"
    return "application/octet-stream"


def extract_task_no(payload: dict) -> str | None:
    return (
        payload.get("taskNo")
        or payload.get("task_no")
        or payload.get("id")
        or payload.get("data", {}).get("taskNo")
        or payload.get("data", {}).get("task_no")
        or payload.get("data", {}).get("id")
    )


def extract_video_url(payload: dict) -> str | None:
    nested = extract_result_payload(payload)
    candidates = [
        nested.get("videoUrl"),
        nested.get("video_url"),
        nested.get("url"),
        nested.get("output"),
        payload.get("videoUrl"),
        payload.get("video_url"),
        payload.get("resultUrl"),
    ]
    for value in candidates:
        if isinstance(value, str) and value.startswith(("http://", "https://")):
            return value
    return None


def extract_result_payload(payload: dict) -> dict:
    values = [
        payload.get("resultData"),
        payload.get("result"),
        payload.get("data", {}).get("resultData") if isinstance(payload.get("data"), dict) else None,
        payload.get("data", {}).get("result") if isinstance(payload.get("data"), dict) else None,
    ]
    for value in values:
        if isinstance(value, dict):
            return value
        if isinstance(value, str):
            try:
                parsed = json.loads(value)
            except json.JSONDecodeError:
                continue
            if isinstance(parsed, dict):
                return parsed
    return {}


def normalize_status(payload: dict) -> str:
    raw_status = str(payload.get("status") or payload.get("data", {}).get("status") or "").lower()
    return STATUS_MAP.get(raw_status, "processing")


def download_video(url: str, output_path: Path, timeout: int) -> None:
    with requests.get(url, stream=True, timeout=timeout) as response:
        response.raise_for_status()
        with output_path.open("wb") as handle:
            for chunk in response.iter_content(chunk_size=1024 * 1024):
                if chunk:
                    handle.write(chunk)


def safe_filename_part(value: str, fallback: str) -> str:
    normalized = re.sub(r"[\\/:*?\"<>|\r\n\t]+", "-", value.strip())
    normalized = re.sub(r"\s+", " ", normalized)
    normalized = re.sub(r"-{2,}", "-", normalized).strip(" .-")
    return normalized or fallback


def video_output_path(output_dir: Path, product_name: str, index: int) -> Path:
    prefix = safe_filename_part(product_name, "ecommerce-video")
    base_path = output_dir / f"{prefix}-{index:02d}.mp4"
    if not base_path.exists():
        return base_path

    duplicate_index = 2
    while True:
        candidate = output_dir / f"{prefix}-{index:02d}-{duplicate_index:02d}.mp4"
        if not candidate.exists():
            return candidate
        duplicate_index += 1


def markdown_link_for_path(path: Path) -> str:
    path_text = str(path)
    name = path.name
    escaped_path = path_text.replace(")", "%29")
    return f"[{name}]({escaped_path})"


def build_input_params(args: argparse.Namespace, prompt: str, image_urls: list[str]) -> dict:
    return {
        "prompt": prompt,
        "imageUrls": image_urls,
        "aspectRatio": args.aspect_ratio,
        "duration": args.duration,
        "durationSeconds": args.duration,
        "resolution": args.resolution,
        "generateAudio": not args.no_audio,
    }


def build_dry_run_record(index: int, item: dict, args: argparse.Namespace, image_urls: list[str]) -> dict:
    video_path = video_output_path(Path(args.output_dir), args.product_name, index)
    return {
        "index": index,
        "title": item["title"],
        "status": "dry_run",
        "task_code": args.task_code,
        "local_video_name": video_path.name,
        "local_markdown_link": markdown_link_for_path(video_path),
        "input_params": build_input_params(args, item["prompt"], image_urls),
    }


def normalize_task_status(record: dict) -> str:
    status = record.get("status")
    if status == "completed":
        return "succeeded"
    if status in {"failed", "timeout"} or record.get("error"):
        return "failed"
    return status or "processing"


def build_user_artifact(record: dict) -> dict | None:
    local_path = record.get("local_video_path")
    remote_url = record.get("video_url")
    if not local_path and not remote_url:
        return None
    artifact = {
        "type": "video",
        "title": record.get("title") or f"video-{record.get('index')}",
    }
    if local_path:
        artifact["path"] = local_path
        artifact["markdownLink"] = record.get("local_markdown_link") or markdown_link_for_path(Path(local_path))
    if remote_url:
        artifact["url"] = remote_url
    if record.get("task_no"):
        artifact["taskNo"] = record["task_no"]
    return artifact


def summarize_records(records: list[dict]) -> dict:
    tasks = []
    user_artifacts = []
    for record in records:
        status = normalize_task_status(record)
        task = {
            "index": record.get("index"),
            "title": record.get("title"),
            "status": status,
        }
        if record.get("task_no"):
            task["taskNo"] = record["task_no"]
            task["task_no"] = record["task_no"]
        if record.get("video_url"):
            task["videoUrl"] = record["video_url"]
        if record.get("local_video_path"):
            task["localVideoPath"] = record["local_video_path"]
        if record.get("local_markdown_link"):
            task["localMarkdownLink"] = record["local_markdown_link"]
        if record.get("error"):
            task["error"] = record["error"]

        artifact = build_user_artifact(record)
        if artifact:
            task["userArtifacts"] = [artifact]
            user_artifacts.append(artifact)
        tasks.append(task)

    failed = sum(1 for task in tasks if task["status"] == "failed")
    succeeded = len(tasks) - failed
    if failed == 0:
        status = "succeeded"
    elif succeeded > 0:
        status = "partial_failed"
    else:
        status = "failed"

    return {
        "ok": failed == 0,
        "status": status,
        "summary": {"total": len(records), "succeeded": succeeded, "failed": failed},
        "tasks": tasks,
        "userArtifacts": user_artifacts,
        "failures": [
            {"index": task["index"], "title": task.get("title"), "error": task.get("error")}
            for task in tasks
            if task["status"] == "failed"
        ],
    }


def run_video_job(
    index: int,
    item: dict,
    args: argparse.Namespace,
    client: ShotFunClient,
    image_urls: list[str],
    output_dir: Path,
) -> dict:
    input_params = build_input_params(args, item["prompt"], image_urls)
    try:
        create_payload = client.create_task(args.project_code, args.task_code, input_params)
        task_no = extract_task_no(create_payload)
        if not task_no:
            raise RuntimeError(f"ShotFun create response missing task id: {create_payload}")

        record = {
            "index": index,
            "title": item["title"],
            "task_no": task_no,
            "status": "processing",
            "video_url": None,
            "prompt": item["prompt"],
            "create_response": create_payload,
        }

        if args.poll:
            deadline = time.time() + args.timeout
            while time.time() < deadline:
                query_payload = client.query_task(task_no)
                record["query_response"] = query_payload
                record["status"] = normalize_status(query_payload)
                record["video_url"] = extract_video_url(query_payload)
                if record["status"] in {"completed", "failed"}:
                    break
                time.sleep(args.poll_interval)

            if record["status"] == "processing":
                record["error"] = f"Polling timed out after {args.timeout} seconds."

            if record["status"] == "completed" and record.get("video_url"):
                video_path = video_output_path(output_dir, args.product_name, index)
                download_video(record["video_url"], video_path, args.timeout)
                record["local_video_path"] = str(video_path)
                record["local_video_name"] = video_path.name
                record["local_markdown_link"] = markdown_link_for_path(video_path)

        return record
    except Exception as error:
        return {
            "index": index,
            "title": item["title"],
            "status": "failed",
            "task_code": args.task_code,
            "prompt": item["prompt"],
            "input_params": input_params,
            "error": str(error),
        }


def main() -> int:
    args = parse_args()
    prompts = load_prompts(args)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    if args.dry_run:
        image_urls = args.image
        client = None
    else:
        client = ShotFunClient(api_key=args.api_key, base_url=args.base_url, timeout=args.timeout)
        image_urls = []
        for image in args.image:
            if is_url(image):
                image_urls.append(image)
            else:
                image_urls.append(client.upload_file(Path(image), args.upload_path))

    if args.dry_run:
        records = [
            build_dry_run_record(index, item, args, image_urls)
            for index, item in enumerate(prompts, 1)
        ]
    else:
        concurrency = max(1, min(args.concurrency, len(prompts)))
        records = []
        with ThreadPoolExecutor(max_workers=concurrency) as executor:
            futures = [
                executor.submit(run_video_job, index, item, args, client, image_urls, output_dir)
                for index, item in enumerate(prompts, 1)
            ]
            for future in as_completed(futures):
                records.append(future.result())
        records.sort(key=lambda record: record["index"])

    metadata_path = output_dir / "seedance_tasks.json"
    metadata_path.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")
    result = {
        "output_dir": str(output_dir),
        "metadata": str(metadata_path),
        "records": records,
        **summarize_records(records),
    }
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:
        print(f"error: {error}", file=sys.stderr)
        raise SystemExit(1)
