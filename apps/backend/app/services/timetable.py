"""Official weekly timetable per section, published per subject."""
from datetime import date, datetime, time
from typing import Optional

from fastapi import HTTPException

from app.db.supabase import get_supabase


WEEKDAY_NAMES = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")


def parse_clock(value: str) -> str:
    raw = (value or "").strip()
    parts = raw.split(":")
    if not parts or not parts[0].isdigit():
        raise HTTPException(status_code=400, detail="Time must be HH:MM")
    hour = int(parts[0])
    minute = int(parts[1]) if len(parts) > 1 and parts[1].isdigit() else 0
    if hour < 0 or hour > 23 or minute < 0 or minute > 59:
        raise HTTPException(status_code=400, detail="Time must be HH:MM")
    return f"{hour:02d}:{minute:02d}:00"


def clock_label(value) -> str:
    if value is None:
        return ""
    if isinstance(value, time):
        return value.strftime("%H:%M")
    text = str(value)
    if len(text) >= 5 and text[2] == ":":
        return text[:5]
    return text


def session_name(start_time, end_time) -> str:
    start = clock_label(start_time)
    end = clock_label(end_time)
    if start and end:
        return f"{start}–{end}"
    return start or end or "Class"


def iso_weekday(class_date: str) -> int:
    return date.fromisoformat(class_date[:10]).weekday()


def _times_overlap(a_start: str, a_end: str, b_start: str, b_end: str) -> bool:
    return a_start < b_end and b_start < a_end


def _assert_dept_subject(user: dict, subject: dict) -> None:
    if user.get("role") != "DEPARTMENT_ADMIN":
        raise HTTPException(status_code=403, detail="Only department admins can edit the timetable")
    if str(user.get("department_id")) != str(subject.get("department_id")):
        raise HTTPException(status_code=403, detail="Cannot access another department's subject")


def get_subject(subject_id: str) -> dict:
    supabase = get_supabase()
    row = None
    try:
        row = (
            supabase.table("subjects")
            .select("id, name, department_id, timetable_published_at")
            .eq("id", subject_id)
            .limit(1)
            .execute()
        )
    except Exception:
        row = None
    if not row or not row.data:
        row = (
            supabase.table("subjects")
            .select("id, name, department_id")
            .eq("id", subject_id)
            .limit(1)
            .execute()
        )
    if not row.data:
        raise HTTPException(status_code=404, detail="Subject not found")
    return row.data[0]


def subject_sections_with_teachers(subject_id: str) -> list[dict]:
    supabase = get_supabase()
    secs = supabase.table("sections").select("id, name").eq("subject_id", subject_id).execute()
    sections = secs.data or []
    if not sections:
        return []
    ids = [s["id"] for s in sections]
    assigned = (
        supabase.table("section_teachers")
        .select("section_id, teacher_id, users(id, name, email)")
        .in_("section_id", ids)
        .execute()
        .data
        or []
    )
    by_section: dict[str, list] = {sid: [] for sid in ids}
    for row in assigned:
        user = row.get("users") or {}
        if isinstance(user, list):
            user = user[0] if user else {}
        by_section.setdefault(row["section_id"], []).append({
            "id": str(user.get("id") or row.get("teacher_id")),
            "name": user.get("name") or user.get("email") or "Teacher",
        })
    out = []
    for s in sections:
        out.append({
            "id": s["id"],
            "name": s["name"],
            "teachers": by_section.get(s["id"], []),
        })
    return out


def list_slots_for_subject(subject_id: str) -> list[dict]:
    supabase = get_supabase()
    sections = supabase.table("sections").select("id").eq("subject_id", subject_id).execute().data or []
    ids = [s["id"] for s in sections]
    if not ids:
        return []
    rows = (
        supabase.table("section_timetable_slots")
        .select("id, section_id, weekday, start_time, end_time")
        .in_("section_id", ids)
        .order("weekday")
        .order("start_time")
        .execute()
        .data
        or []
    )
    for r in rows:
        r["start_time"] = clock_label(r.get("start_time"))
        r["end_time"] = clock_label(r.get("end_time"))
    return rows


def get_subject_timetable(user: dict, subject_id: str) -> dict:
    subject = get_subject(subject_id)
    _assert_dept_subject(user, subject)
    return {
        "subject_id": subject["id"],
        "subject_name": subject.get("name"),
        "timetable_published_at": subject.get("timetable_published_at"),
        "published": bool(subject.get("timetable_published_at")),
        "sections": subject_sections_with_teachers(subject_id),
        "slots": list_slots_for_subject(subject_id),
    }


def add_slot(user: dict, subject_id: str, section_id: str, weekday: int, start_time: str, end_time: str) -> dict:
    subject = get_subject(subject_id)
    _assert_dept_subject(user, subject)
    if weekday < 0 or weekday > 6:
        raise HTTPException(status_code=400, detail="Weekday must be 0 (Mon) through 6 (Sun)")
    start = parse_clock(start_time)
    end = parse_clock(end_time)
    if end <= start:
        raise HTTPException(status_code=400, detail="End time must be after start time")

    supabase = get_supabase()
    section = (
        supabase.table("sections")
        .select("id, name, subject_id")
        .eq("id", section_id)
        .limit(1)
        .execute()
    )
    if not section.data or str(section.data[0].get("subject_id")) != str(subject_id):
        raise HTTPException(status_code=400, detail="Section does not belong to this subject")

    teachers = (
        supabase.table("section_teachers")
        .select("teacher_id")
        .eq("section_id", section_id)
        .execute()
        .data
        or []
    )
    if not teachers:
        raise HTTPException(
            status_code=400,
            detail="Assign a teacher to this section before adding a class time",
        )

    existing = (
        supabase.table("section_timetable_slots")
        .select("id, start_time, end_time")
        .eq("section_id", section_id)
        .eq("weekday", weekday)
        .execute()
        .data
        or []
    )
    for row in existing:
        if _times_overlap(start, end, parse_clock(clock_label(row["start_time"])), parse_clock(clock_label(row["end_time"]))):
            raise HTTPException(status_code=400, detail="This section already has a class in that time window")

    result = (
        supabase.table("section_timetable_slots")
        .insert({
            "section_id": section_id,
            "weekday": weekday,
            "start_time": start,
            "end_time": end,
        })
        .execute()
    )
    if not result.data:
        raise HTTPException(status_code=500, detail="Failed to add slot")
    row = result.data[0]
    row["start_time"] = clock_label(row.get("start_time"))
    row["end_time"] = clock_label(row.get("end_time"))
    return row


def delete_slot(user: dict, subject_id: str, slot_id: str) -> None:
    subject = get_subject(subject_id)
    _assert_dept_subject(user, subject)
    supabase = get_supabase()
    slot = (
        supabase.table("section_timetable_slots")
        .select("id, section_id")
        .eq("id", slot_id)
        .limit(1)
        .execute()
    )
    if not slot.data:
        raise HTTPException(status_code=404, detail="Slot not found")
    section = (
        supabase.table("sections")
        .select("subject_id")
        .eq("id", slot.data[0]["section_id"])
        .limit(1)
        .execute()
    )
    if not section.data or str(section.data[0].get("subject_id")) != str(subject_id):
        raise HTTPException(status_code=404, detail="Slot not found")
    supabase.table("section_timetable_slots").delete().eq("id", slot_id).execute()


def publish_timetable(user: dict, subject_id: str) -> dict:
    subject = get_subject(subject_id)
    _assert_dept_subject(user, subject)
    slots = list_slots_for_subject(subject_id)
    if not slots:
        raise HTTPException(status_code=400, detail="Add at least one class time before finalizing")
    now = datetime.utcnow().isoformat()
    supabase = get_supabase()
    result = (
        supabase.table("subjects")
        .update({"timetable_published_at": now})
        .eq("id", subject_id)
        .execute()
    )
    if not result.data:
        raise HTTPException(
            status_code=500,
            detail="Could not finalize timetable. Apply migration 006_timetable.sql.",
        )
    return {
        "subject_id": subject_id,
        "timetable_published_at": result.data[0].get("timetable_published_at") or now,
        "published": True,
    }


def teacher_section_ids(user: dict) -> list[str]:
    supabase = get_supabase()
    user_id = user.get("user_id") or user.get("sub")
    assigned = (
        supabase.table("section_teachers")
        .select("section_id")
        .eq("teacher_id", user_id)
        .execute()
        .data
        or []
    )
    return [r["section_id"] for r in assigned if r.get("section_id")]


def teacher_agenda(user: dict, class_date: str) -> dict:
    supabase = get_supabase()
    try:
        weekday = iso_weekday(class_date)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid date") from exc

    section_ids = teacher_section_ids(user)
    scheduled: list[dict] = []
    extra: list[dict] = []
    if not section_ids:
        return {"date": class_date, "weekday": weekday, "scheduled": [], "extra": []}

    try:
        sections = (
            supabase.table("sections")
            .select("id, name, subject_id, subjects(id, name, timetable_published_at)")
            .in_("id", section_ids)
            .execute()
            .data
            or []
        )
    except Exception:
        sections = (
            supabase.table("sections")
            .select("id, name, subject_id, subjects(id, name)")
            .in_("id", section_ids)
            .execute()
            .data
            or []
        )
    section_map = {}
    for s in sections:
        subj = s.pop("subjects", None) or {}
        if isinstance(subj, list):
            subj = subj[0] if subj else {}
        s["subject_name"] = subj.get("name")
        s["timetable_published_at"] = subj.get("timetable_published_at")
        if not s.get("subject_id"):
            s["subject_id"] = subj.get("id")
        section_map[s["id"]] = s

    published_section_ids = [
        sid for sid, s in section_map.items() if s.get("timetable_published_at")
    ]
    slots = []
    if published_section_ids:
        try:
            slots = (
                supabase.table("section_timetable_slots")
                .select("id, section_id, weekday, start_time, end_time")
                .in_("section_id", published_section_ids)
                .eq("weekday", weekday)
                .order("start_time")
                .execute()
                .data
                or []
            )
        except Exception:
            slots = []

    try:
        classes = (
            supabase.table("attendance_classes")
            .select("id, subject_id, section_id, class_date, name, start_time, end_time, timetable_slot_id, source, created_by")
            .in_("section_id", section_ids)
            .eq("class_date", class_date)
            .execute()
            .data
            or []
        )
    except Exception:
        classes = (
            supabase.table("attendance_classes")
            .select("id, subject_id, section_id, class_date, name, created_by")
            .in_("section_id", section_ids)
            .eq("class_date", class_date)
            .execute()
            .data
            or []
        )
    by_slot = {str(c["timetable_slot_id"]): c for c in classes if c.get("timetable_slot_id")}
    class_ids = [c["id"] for c in classes]
    counts: dict[str, int] = {}
    if class_ids:
        att = (
            supabase.table("attendance")
            .select("class_id")
            .in_("class_id", class_ids)
            .execute()
            .data
            or []
        )
        for a in att:
            cid = a.get("class_id")
            if cid:
                counts[cid] = counts.get(cid, 0) + 1

    for slot in slots:
        section = section_map.get(slot["section_id"]) or {}
        inst = by_slot.get(str(slot["id"]))
        start = clock_label(slot.get("start_time"))
        end = clock_label(slot.get("end_time"))
        scheduled.append({
            "timetable_slot_id": slot["id"],
            "subject_id": section.get("subject_id"),
            "subject_name": section.get("subject_name"),
            "section_id": slot["section_id"],
            "section_name": section.get("name"),
            "start_time": start,
            "end_time": end,
            "name": session_name(start, end),
            "class_id": inst["id"] if inst else None,
            "present_count": counts.get(inst["id"], 0) if inst else 0,
        })

    user_id = str(user.get("user_id") or user.get("sub") or "")
    for c in classes:
        if c.get("timetable_slot_id"):
            continue
        created = str(c.get("created_by") or "")
        if created and created != user_id:
            continue
        section = section_map.get(c.get("section_id")) or {}
        start = clock_label(c.get("start_time"))
        end = clock_label(c.get("end_time"))
        extra.append({
            "class_id": c["id"],
            "subject_id": c.get("subject_id") or section.get("subject_id"),
            "subject_name": section.get("subject_name"),
            "section_id": c.get("section_id"),
            "section_name": section.get("name"),
            "start_time": start,
            "end_time": end,
            "name": c.get("name") or session_name(start, end),
            "present_count": counts.get(c["id"], 0),
            "source": "manual",
        })
    extra.sort(key=lambda r: r.get("start_time") or r.get("name") or "")
    return {"date": class_date, "weekday": weekday, "scheduled": scheduled, "extra": extra}
