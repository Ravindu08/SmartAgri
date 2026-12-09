"""Turning crop guidance into dated tasks."""
from datetime import date as _date
from datetime import timedelta as _timedelta


def _gen_cultivation_tasks(crop_data: dict, planting_date_str: str) -> list:
    # Raises rather than returning [] on a bad date: an empty task list is
    # indistinguishable from a crop that legitimately has no activities, which
    # is how a session with no schedule used to get created silently.
    # StartCultivationRequest already rejects bad dates, so this only fires for
    # a caller that bypassed the model.
    pd = _date.fromisoformat(planting_date_str)
    # A late start keeps the real dates, so missed tasks show as overdue.
    tasks = []

    for stage in crop_data.get("stages", []):
        for i, act in enumerate(stage.get("activities", [])):
            day   = act.get("day", 0)
            sched = pd + _timedelta(days=day)
            tasks.append({
                "id":             f"s-{stage['id']}-{i}",
                "type":           act.get("type", "monitor"),
                "title":          act.get("title", ""),
                "description":    act.get("description", ""),
                "why":            act.get("why", ""),
                "day":            day,
                "scheduled_date": sched.isoformat(),
                "stage_id":       str(stage["id"]),
                "stage_name":     stage.get("name", ""),
                "status":         "pending",
            })

    for i, fert in enumerate(crop_data.get("fertilization", [])):
        day   = fert.get("day", 0)
        sched = pd + _timedelta(days=day)
        apps  = fert.get("applications", [])
        mat   = apps[0]["material"] if apps else fert.get("timing", "Fertilize")
        tasks.append({
            "id":             f"f-{i}",
            "type":           "fertilize",
            "title":          f"Fertilize: {mat}",
            "description":    fert.get("timing", ""),
            "why":            fert.get("why", ""),
            "day":            day,
            "scheduled_date": sched.isoformat(),
            "stage_id":       "fertilization",
            "stage_name":     "Fertilization",
            "status":         "pending",
        })

    irrigation = crop_data.get("irrigation", {})
    # critical_stages holds descriptive phases for display ("Pod Fill (Day 50–80)");
    # critical_stage_names lists the matching stage names the checks are scheduled on.
    critical   = set(irrigation.get("critical_stage_names") or irrigation.get("critical_stages", []))
    irrig_note = irrigation.get("frequency", "")
    for stage in crop_data.get("stages", []):
        if stage.get("name") not in critical:
            continue
        start_d = max(0, stage.get("day_start", 0))
        end_d   = stage.get("day_end", start_d + 7)
        w = 0
        d = start_d
        while d <= end_d:
            sched = pd + _timedelta(days=d)
            tasks.append({
                "id":             f"irr-{stage['id']}-w{w}",
                "type":           "water",
                "title":          f"Irrigation check — {stage.get('name', '')}",
                "description":    irrig_note,
                "why":            "",
                "day":            d,
                "scheduled_date": sched.isoformat(),
                "stage_id":       str(stage["id"]),
                "stage_name":     stage.get("name", ""),
                "status":         "pending",
            })
            d += 7
            w += 1

    return tasks
