"""GET /guidance."""
from fastapi import APIRouter
from fastapi import HTTPException
from ml_service.guidance.data import crop_guidance_db


router = APIRouter()


# ── Crop Guidance endpoints ───────────────────────────────────────────────────
@router.get("/guidance")
async def guidance_list():
    """Return a sorted list of crops that have guidance data available."""
    return {
        "crops": sorted(crop_guidance_db.keys()),
        "total": len(crop_guidance_db),
    }


@router.get("/guidance/{crop_name}")
async def guidance_detail(crop_name: str):
    """Return full lifecycle guidance for a given crop."""
    # Try exact match first, then case-insensitive
    data = crop_guidance_db.get(crop_name)
    if data is None:
        match = next(
            (k for k in crop_guidance_db if k.lower() == crop_name.lower()), None
        )
        if match:
            data = crop_guidance_db[match]
    if data is None:
        raise HTTPException(
            404,
            f"No guidance found for '{crop_name}'. "
            f"Available: {sorted(crop_guidance_db.keys())}",
        )
    return {"success": True, "crop": crop_name, "data": data}
