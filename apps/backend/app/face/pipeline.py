"""
InsightFace face detection and embedding extraction.
Uses RetinaFace for detection and ArcFace for recognition.
Execution provider: auto (CUDA on Linux, CPU on Mac — CoreML corrupts ArcFace
embeddings), cuda, coreml, or cpu.
"""
import numpy as np
import sys
from typing import List, Optional
import cv2

_pipeline = None


def _detect_providers() -> List[str]:
    """Choose ONNX execution providers by platform and FACE_EXECUTION_PROVIDER env."""
    from app.config import get_settings
    settings = get_settings()
    mode = (settings.face_execution_provider or "auto").lower()

    if mode == "cpu":
        return ["CPUExecutionProvider"]

    if mode == "cuda":
        return ["CUDAExecutionProvider", "CPUExecutionProvider"]

    if mode == "coreml":
        return ["CoreMLExecutionProvider", "CPUExecutionProvider"]

    # auto: CoreML/ANE is not numerically compatible with buffalo_l ArcFace.
    # It still detects faces, but embeddings collapse to ~0.2 cosine vs CPU-enrolled
    # gallery vectors, which looks like "wrong person, 23% confidence".
    if sys.platform == "linux":
        return ["CUDAExecutionProvider", "CPUExecutionProvider"]
    return ["CPUExecutionProvider"]


def get_pipeline():
    global _pipeline
    if _pipeline is None:
        from insightface.app import FaceAnalysis
        providers = _detect_providers()
        attempts = [providers]
        if providers != ["CPUExecutionProvider"]:
            attempts.append(["CPUExecutionProvider"])
        last_err = None
        for prov in attempts:
            try:
                app = FaceAnalysis(
                    name="buffalo_l",
                    allowed_modules=["detection", "recognition"],
                    providers=prov,
                )
                use_cpu = prov == ["CPUExecutionProvider"] or (
                    "CUDAExecutionProvider" not in prov and "CoreMLExecutionProvider" not in prov
                )
                app.prepare(ctx_id=-1 if use_cpu else 0, det_size=(640, 640))
                _pipeline = app
                break
            except Exception as exc:
                last_err = exc
                _pipeline = None
        if _pipeline is None:
            raise RuntimeError(f"Failed to initialize InsightFace: {last_err}")
    return _pipeline


# Attendance stills: run SCRFD on overlapping crops so back-row faces stay
# large on the 640 detector canvas. Enrollment keeps a single full-image pass.
_ATTENDANCE_MAX_SIDE = 1920
_ATTENDANCE_TILE = 1280
_ATTENDANCE_TILE_OVERLAP = 0.2
_ATTENDANCE_MAX_TILES = 4
_NMS_IOU = 0.45


def detect_and_embed(image: np.ndarray) -> List[dict]:
    """
    Detect faces and extract embeddings.
    Returns list of dicts with keys: bbox, embedding, det_score
    """
    app = get_pipeline()
    faces = app.get(image)
    results = []
    for f in faces:
        if f.det_score <= 0.5:
            continue
        emb = getattr(f, "normed_embedding", None)
        if emb is None:
            emb = f.embedding
        if emb is None:
            continue
        results.append({
            "bbox": f.bbox.tolist(),
            "embedding": np.asarray(emb, dtype=np.float32).tolist(),
            "det_score": float(f.det_score),
        })
    return results


def _tile_origins(length: int, tile: int, stride: int) -> List[int]:
    if length <= tile:
        return [0]
    stride = max(1, stride)
    last = length - tile
    origins = [0]
    x = stride
    while x < last:
        origins.append(x)
        x += stride
    if origins[-1] != last:
        origins.append(last)
    return origins


def plan_attendance_tiles(
    height: int,
    width: int,
    tile: int = _ATTENDANCE_TILE,
    overlap: float = _ATTENDANCE_TILE_OVERLAP,
    max_tiles: int = _ATTENDANCE_MAX_TILES,
) -> List[tuple]:
    """Return (x, y, tw, th) crops covering the image. Empty if one 640 pass is enough."""
    if height < 1 or width < 1:
        return []
    if max(height, width) <= tile:
        return []
    t = tile
    xs: List[int] = []
    ys: List[int] = []
    tw0 = th0 = t
    while True:
        tw0 = min(t, width)
        th0 = min(t, height)
        stride_x = max(1, int(tw0 * (1.0 - overlap)))
        stride_y = max(1, int(th0 * (1.0 - overlap)))
        xs = _tile_origins(width, tw0, stride_x)
        ys = _tile_origins(height, th0, stride_y)
        if len(xs) * len(ys) <= max_tiles or t >= max(height, width):
            break
        t = min(max(height, width), max(t + 128, int(t * 1.25)))
    if tw0 >= width and th0 >= height:
        return []
    tiles = []
    for y in ys:
        for x in xs:
            tiles.append((x, y, min(tw0, width - x), min(th0, height - y)))
    return tiles


def _iou(a: List[float], b: List[float]) -> float:
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inter <= 0:
        return 0.0
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter
    return inter / union if union > 0 else 0.0


def nms_faces(faces: List[dict], iou_thresh: float = _NMS_IOU) -> List[dict]:
    if len(faces) <= 1:
        return faces
    order = sorted(range(len(faces)), key=lambda i: faces[i]["det_score"], reverse=True)
    kept: List[int] = []
    for i in order:
        box = faces[i]["bbox"]
        if all(_iou(box, faces[j]["bbox"]) < iou_thresh for j in kept):
            kept.append(i)
    return [faces[i] for i in kept]


def _downscale_max_side(image: np.ndarray, max_side: int = _ATTENDANCE_MAX_SIDE):
    h, w = image.shape[:2]
    longest = max(h, w)
    if longest <= max_side:
        return image, 1.0
    scale = max_side / float(longest)
    resized = cv2.resize(
        image,
        (max(1, int(round(w * scale))), max(1, int(round(h * scale)))),
        interpolation=cv2.INTER_AREA,
    )
    return resized, scale


def detect_and_embed_tiled(image: np.ndarray) -> List[dict]:
    """
    Overlapping tiles on a downscaled still. Bboxes are in original-image coordinates.
    Live/enrollment should call detect_and_embed instead.
    """
    work, scale = _downscale_max_side(image)
    h, w = work.shape[:2]
    tiles = plan_attendance_tiles(h, w)
    if not tiles:
        faces = detect_and_embed(work)
    else:
        merged: List[dict] = []
        for x, y, tw, th in tiles:
            if tw < 32 or th < 32:
                continue
            crop = work[y:y + th, x:x + tw]
            for face in detect_and_embed(crop):
                x1, y1, x2, y2 = face["bbox"]
                merged.append({
                    "bbox": [x1 + x, y1 + y, x2 + x, y2 + y],
                    "embedding": face["embedding"],
                    "det_score": face["det_score"],
                })
        faces = nms_faces(merged)

    if scale != 1.0 and faces:
        inv = 1.0 / scale
        for face in faces:
            face["bbox"] = [c * inv for c in face["bbox"]]
    return faces


def crop_face(image: np.ndarray, bbox: List[float], padding: float = 0.1) -> np.ndarray:
    """Crop face from image with padding."""
    h, w = image.shape[:2]
    x1, y1, x2, y2 = bbox
    bw, bh = x2 - x1, y2 - y1
    pad_w, pad_h = bw * padding, bh * padding
    x1 = max(0, int(x1 - pad_w))
    y1 = max(0, int(y1 - pad_h))
    x2 = min(w, int(x2 + pad_w))
    y2 = min(h, int(y2 + pad_h))
    return image[y1:y2, x1:x2]


def _decode_with_pil(image_bytes: bytes):
    try:
        import io
        from PIL import Image, ImageOps
        try:
            from pillow_heif import register_heif_opener
            register_heif_opener()
        except Exception:
            pass
        im = Image.open(io.BytesIO(image_bytes))
        im = ImageOps.exif_transpose(im)
        im = im.convert("RGB")
        return cv2.cvtColor(np.array(im), cv2.COLOR_RGB2BGR)
    except Exception:
        return None


def decode_image(image_bytes: bytes) -> np.ndarray:
    """Decode image bytes to numpy BGR, honoring EXIF orientation."""
    img = _decode_with_pil(image_bytes)
    if img is None:
        nparr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if img is None:
        raw = image_bytes[:16] if image_bytes else b""
        if raw[4:8] == b"ftyp" or b"heic" in raw.lower() or b"heif" in raw.lower():
            raise ValueError("This photo format is not supported. Upload a JPEG or PNG of the ID card.")
        raise ValueError("Invalid image")
    return img
