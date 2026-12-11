#!/usr/bin/env python3
"""Collecte l'état du NAS TrueNAS pour cockpit.

Lancé par une tâche cron TrueNAS (root, toutes les 5 minutes). N'écrit qu'un
fichier JSON, que le conteneur cockpit monte en lecture seule. Le script ne
modifie rien sur le système : il ne fait que lire (zpool, zfs, smartctl,
midclt, journalctl).

Usage : cockpit-collector.py /chemin/vers/host.json [tag-du-journal]

Le tag désigne la sauvegarde suivie : le script de sauvegarde écrit « OK … » ou
« FAILED … » dans le journal système avec `logger -t <tag>` (en root). Par défaut : backup.
"""

import json
import os
import re
import socket
import subprocess
import sys
import tempfile
from datetime import datetime, timezone

# Lancé en root par cron : les programmes appelés ne viennent que des dossiers système.
os.environ["PATH"] = "/usr/sbin:/usr/bin:/sbin:/bin"


def run(*args, timeout=30):
    try:
        out = subprocess.run(args, capture_output=True, text=True, timeout=timeout)
        return out.stdout
    except (OSError, subprocess.TimeoutExpired):
        return ""


def run_json(*args, timeout=30):
    try:
        return json.loads(run(*args, timeout=timeout) or "null")
    except json.JSONDecodeError:
        return None


def iso(ts):
    return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()


def memory():
    info = {}
    with open("/proc/meminfo") as f:
        for line in f:
            key, value = line.split(":", 1)
            info[key] = int(value.split()[0]) * 1024
    return {"totalBytes": info.get("MemTotal", 0), "availableBytes": info.get("MemAvailable", 0)}


def pools():
    result = []
    for line in run("zpool", "list", "-Hp", "-o", "name,health,capacity,size,alloc").splitlines():
        name, health, cap, size, alloc = line.split("\t")
        errors = {"read": 0, "write": 0, "cksum": 0}
        in_config = False
        for row in run("zpool", "status", "-p", name).splitlines():
            cols = row.split()
            if cols[:2] == ["NAME", "STATE"]:
                in_config = True
                continue
            if in_config:
                if not row.strip() or row.startswith("errors:"):
                    break
                if len(cols) >= 5 and all(c.isdigit() for c in cols[2:5]):
                    # Les lignes pool / vdev / disque ont chacune leurs compteurs :
                    # on garde le maximum pour ne pas compter deux fois.
                    for key, value in zip(("read", "write", "cksum"), cols[2:5]):
                        errors[key] = max(errors[key], int(value))
        result.append({
            "name": name,
            "health": health,
            "capacityPct": int(cap),
            "sizeBytes": int(size),
            "allocBytes": int(alloc),
            "errors": errors,
        })
    return result


def smart_attr(data, attr_id):
    for attr in (data.get("ata_smart_attributes") or {}).get("table", []):
        if attr.get("id") == attr_id:
            return (attr.get("raw") or {}).get("value")
    return None


def disks():
    result = []
    seen = set()
    for dev in (run_json("smartctl", "--scan", "-j") or {}).get("devices", []):
        name = dev.get("name")
        if not name or name in seen:
            continue
        seen.add(name)
        data = run_json("smartctl", "-a", "-j", name, timeout=60) or {}
        nvme = data.get("nvme_smart_health_information_log") or {}
        result.append({
            "device": os.path.basename(name),
            "model": data.get("model_name"),
            "serial": data.get("serial_number"),
            "passed": (data.get("smart_status") or {}).get("passed"),
            "temperatureC": (data.get("temperature") or {}).get("current"),
            "powerOnHours": (data.get("power_on_time") or {}).get("hours"),
            "crcErrors": smart_attr(data, 199),
            "reallocated": smart_attr(data, 5),
            "pending": smart_attr(data, 197) if nvme == {} else nvme.get("media_errors"),
        })
    return result


def snapshots():
    tasks = run_json("midclt", "call", "pool.snapshottask.query") or []
    total = 0
    newest = None
    for line in run("zfs", "list", "-Hp", "-t", "snapshot", "-o", "name,creation", timeout=120).splitlines():
        name, creation = line.split("\t")
        if "/ix-apps" in name or "/.ix-" in name:
            continue
        total += 1
        newest = max(newest or 0, int(creation))
    return {
        "tasksEnabled": sum(1 for t in tasks if t.get("enabled")),
        "total": total,
        "newestAt": iso(newest) if newest else None,
    }


def backup(tag):
    # _UID=0 : seuls les messages écrits par root comptent. Sans ce filtre, n'importe quel compte
    # (ou un conteneur qui journalise via journald) pourrait écrire « OK » sous ce tag.
    out = run("journalctl", "-t", tag, "_UID=0", "-o", "json", "--no-pager", "-n", "50", "--since", "-14d")
    last = None
    for line in out.splitlines():
        try:
            entry = json.loads(line)
        except json.JSONDecodeError:
            continue
        msg = entry.get("MESSAGE", "")
        if isinstance(msg, str) and (msg.startswith("OK") or msg.startswith("FAILED")):
            last = {
                "at": iso(int(entry["__REALTIME_TIMESTAMP"]) / 1_000_000),
                "ok": msg.startswith("OK"),
                "message": msg,
            }
    return last


def truenas():
    status = run_json("midclt", "call", "update.status", timeout=60) or {}
    new = ((status.get("status") or {}).get("new_version") or {})
    return {
        "version": (run("midclt", "call", "system.version").strip().strip('"') or None),
        "updateAvailable": new.get("version") if isinstance(new, dict) else None,
    }


def apps():
    rows = run_json("midclt", "call", "app.query", "[]", '{"select": ["name", "state", "upgrade_available"]}') or []
    return [
        {"name": a["name"], "state": a.get("state", "?"), "upgradeAvailable": bool(a.get("upgrade_available"))}
        for a in rows
    ]


def main():
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    target = sys.argv[1]
    tag = sys.argv[2] if len(sys.argv) == 3 else "backup"
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,64}", tag):
        sys.exit("tag du journal invalide")
    with open("/proc/uptime") as f:
        uptime = float(f.read().split()[0])
    status = {
        "collectedAt": datetime.now(timezone.utc).isoformat(),
        "hostname": socket.gethostname(),
        "uptimeSeconds": int(uptime),
        "load": [round(x, 2) for x in os.getloadavg()],
        "memory": memory(),
        "pools": pools(),
        "disks": disks(),
        "snapshots": snapshots(),
        "backup": backup(tag),
        "truenas": truenas(),
        "apps": apps(),
    }
    directory = os.path.dirname(os.path.abspath(target))
    os.makedirs(directory, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=directory, prefix=".host-")
    with os.fdopen(fd, "w") as f:
        json.dump(status, f, indent=1)
    os.chmod(tmp, 0o644)
    os.replace(tmp, target)


if __name__ == "__main__":
    main()
