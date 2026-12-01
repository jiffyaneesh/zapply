from __future__ import annotations

from typing import Any

from app.profile.schema import Profile


def resume_diff(original: Profile, tailored: Profile) -> list[dict[str, Any]]:
    changes: list[dict[str, Any]] = []
    if (original.summary or "").strip() != (tailored.summary or "").strip():
        changes.append(
            {
                "path": "summary",
                "before": original.summary,
                "after": tailored.summary,
            }
        )
    if original.skills != tailored.skills:
        changes.append(
            {
                "path": "skills",
                "before": original.skills,
                "after": tailored.skills,
            }
        )

    n = max(len(original.work_experience), len(tailored.work_experience))
    for i in range(n):
        o = original.work_experience[i] if i < len(original.work_experience) else None
        t = tailored.work_experience[i] if i < len(tailored.work_experience) else None
        label = (t or o).company if (t or o) else f"role[{i}]"
        if o is None or t is None:
            changes.append(
                {
                    "path": f"work[{i}].{label}",
                    "before": o.model_dump() if o else None,
                    "after": t.model_dump() if t else None,
                }
            )
            continue
        if o.title != t.title:
            changes.append(
                {"path": f"work[{i}].title", "before": o.title, "after": t.title}
            )
        o_bullets = o.bullets
        t_bullets = t.bullets
        max_b = max(len(o_bullets), len(t_bullets))
        for j in range(max_b):
            before = o_bullets[j] if j < len(o_bullets) else ""
            after = t_bullets[j] if j < len(t_bullets) else ""
            if before != after:
                changes.append(
                    {
                        "path": f"work[{i}].bullets[{j}]",
                        "company": label,
                        "before": before,
                        "after": after,
                    }
                )
    return changes
