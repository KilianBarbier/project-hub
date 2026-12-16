#!/usr/bin/env python3
"""ph.py — client de Project Hub pour agents de développement.

Bibliothèque standard uniquement. Sortie : JSON UTF-8 sur stdout ; code de sortie 0 si ok, 1 sinon.
Le jeton n'est jamais affiché : il est lu dans le fichier indiqué par la découverte.

Découverte (dans l'ordre) :
  1. --url / PH_URL (+ PH_TOKEN_FILE pour le jeton)
  2. fichier de découverte PH_DISCOVERY, sinon ~/.project-hub/discovery.json (écrit par Project Hub au démarrage)
  3. sonde de l'adresse par défaut http://127.0.0.1:4317

Commandes principales : doctor, projects, find, context, get, set, note, sync, propose, request,
check-locations, compare, github-sync, api-help. `ph.py <commande> -h` pour le détail.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

CLIENT_VERSION = "1.0.0"
REQUIRES_API = 2
DEFAULT_URL = "http://127.0.0.1:4317"
TYPE_LIST = {"task": "tasks", "feature": "features", "issue": "issues", "phase": "phases", "request": "requests", "location": "locations"}

for stream in (sys.stdout, sys.stderr):  # Windows : console souvent en cp1252
    try:
        stream.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[attr-defined]
    except Exception:
        pass


class PHError(Exception):
    def __init__(self, error: str, hint: str | None = None, status: int | None = None, details=None):
        super().__init__(error)
        self.error, self.hint, self.status, self.details = error, hint, status, details


def out(obj, code: int = 0):
    sys.stdout.write(json.dumps(obj, ensure_ascii=False, indent=2) + "\n")
    sys.exit(code)


# ── Découverte et transport ──────────────────────────────────────────────────

def discovery_file() -> Path:
    return Path(os.environ.get("PH_DISCOVERY") or Path.home() / ".project-hub" / "discovery.json")


def read_json_file(p: Path):
    return json.loads(p.read_text(encoding="utf-8-sig"))


class Client:
    def __init__(self, url: str | None = None, timeout: float = 15):
        self.timeout = timeout
        self.source = None
        self.disc: dict = {}
        url = url or os.environ.get("PH_URL")
        if url:
            self.source = "argument/PH_URL"
        else:
            f = discovery_file()
            if f.exists():
                try:
                    self.disc = read_json_file(f)
                    url = self.disc.get("url")
                    self.source = str(f)
                except Exception:
                    pass
        if not url:
            url, self.source = DEFAULT_URL, "adresse par défaut"
        self.base = url.rstrip("/") + "/api"
        self._token: str | None = None

    def token_path(self) -> Path | None:
        p = os.environ.get("PH_TOKEN_FILE") or self.disc.get("token_path")
        if not p:
            try:
                p = self.request("GET", "/ai/ping", auth=False).get("token_path")
            except PHError:
                p = None
        return Path(p) if p else None

    def token(self) -> str:
        if self._token is None:
            p = self.token_path()
            if not p or not p.exists():
                raise PHError("Jeton de Project Hub introuvable.", "Lancer Project Hub une fois : il crée data/token.txt et le fichier de découverte.")
            self._token = p.read_text(encoding="utf-8-sig").strip()
        return self._token

    def request(self, method: str, path: str, body=None, auth: bool = True, timeout: float | None = None):
        data = None if body is None else json.dumps(body, ensure_ascii=False).encode("utf-8")
        headers = {"Accept": "application/json", "User-Agent": f"ph.py/{CLIENT_VERSION}"}
        if data is not None:
            headers["Content-Type"] = "application/json; charset=utf-8"
        if auth:
            headers["Authorization"] = "Bearer " + self.token()
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout or self.timeout) as r:
                raw = r.read().decode("utf-8")
                ctype = r.headers.get("content-type", "")
                return json.loads(raw) if "json" in ctype else raw
        except urllib.error.HTTPError as e:
            try:
                payload = json.loads(e.read().decode("utf-8"))
            except Exception:
                payload = {}
            msg = payload.get("error") or f"HTTP {e.code}"
            hint = {
                401: "Jeton refusé : Project Hub a peut-être été réinstallé. Relancer `ph.py doctor`.",
                403: "Règle de Project Hub : fournir une preuve (evidence), ou passer par une proposition / demander à l'utilisateur.",
                404: "Élément ou projet introuvable : vérifier l'identifiant (`ph.py get …`).",
                409: "Conflit avec l'état actuel : relire le contexte avant de réessayer.",
                400: "Données invalides : corriger l'opération indiquée et renvoyer tout le lot.",
            }.get(e.code)
            raise PHError(msg, hint, e.code, payload.get("details"))
        except (urllib.error.URLError, ConnectionError, TimeoutError, OSError) as e:
            reason = getattr(e, "reason", e)
            raise PHError(f"Project Hub ne répond pas à {self.base} ({reason}).",
                          "Demander à l'utilisateur de lancer Project Hub (Project Hub.cmd). En fin de session, garder le lot dans un fichier pour le renvoyer plus tard.")


# ── Utilitaires ──────────────────────────────────────────────────────────────

def norm(p: str) -> str:
    s = os.path.normcase(os.path.abspath(p)).replace("\\", "/").rstrip("/")
    return s


def find_project(c: Client, path: str | None = None):
    cwd = norm(path or os.getcwd())
    best = None
    for p in c.request("GET", "/ai/projects"):
        for loc in p.get("paths") or []:
            n = norm(loc)
            if cwd == n or cwd.startswith(n + "/"):
                if not best or len(n) > best[1]:
                    best = (p, len(n), loc)
    if not best:
        return None
    p, _, loc = best
    return {"id": p["id"], "name": p["name"], "matched_location": loc, "status": p.get("status"), "next": p.get("next")}


def project_id(c: Client, args) -> int:
    if getattr(args, "project", None):
        return int(args.project)
    f = find_project(c)
    if not f:
        raise PHError("Aucun projet de Project Hub ne correspond au dossier courant.",
                      "Passer --project ID (voir `ph.py projects`), ou proposer d'importer le projet (references/project-import.md).")
    return f["id"]


def load_body(src: str):
    raw = sys.stdin.read() if src == "-" else Path(src).read_text(encoding="utf-8-sig")
    try:
        return json.loads(raw)
    except json.JSONDecodeError as e:
        raise PHError(f"JSON invalide dans {src} : {e}", "Vérifier le fichier (UTF-8, guillemets doubles, virgules).")


def verify(c: Client, pid: int, ops: list, results: list):
    """Relit les éléments dont le statut devait changer et compare."""
    checks, cache = [], {}
    for i, o in enumerate(ops):
        st = (o.get("data") or {}).get("status")
        typ = o.get("type")
        if not st or typ not in TYPE_LIST or o.get("op") not in ("create", "update"):
            continue
        eid = o.get("id")
        if not isinstance(eid, int):
            eid = next((r.get("id") for r in results if r.get("i") == i), None)
        if not eid:
            continue
        what = TYPE_LIST[typ]
        if what not in cache:
            cache[what] = {x["id"]: x for x in c.request("GET", f"/ai/projects/{pid}/{what}")}
        actual = (cache[what].get(eid) or {}).get("status")
        checks.append({"type": typ, "id": eid, "expected": st, "actual": actual, "ok": actual == st})
    return checks


# ── Commandes ────────────────────────────────────────────────────────────────

def cmd_doctor(c: Client, args):
    """Diagnostic sans écriture."""
    rep: dict = {"client_version": CLIENT_VERSION, "discovery": c.source, "api": c.base}
    try:
        ping = c.request("GET", "/ai/ping", auth=False, timeout=5)
        rep["server"] = {"reachable": True, "version": ping.get("version"), "api_version": ping.get("api_version")}
        rep["compatible"] = (ping.get("api_version") or 0) >= REQUIRES_API
    except PHError as e:
        rep["server"] = {"reachable": False, "error": e.error}
        rep["ok"] = False
        rep["hint"] = e.hint
        return out(rep, 1)
    try:
        c.request("GET", "/ai/projects")
        rep["auth"] = "ok"
        rep["project"] = find_project(c, args.path)
        if not rep["project"]:
            rep["project_hint"] = "Dossier non suivi : `ph.py projects` pour choisir, ou proposer un import."
    except PHError as e:
        rep["auth"] = e.error
        rep["ok"] = False
        rep["hint"] = e.hint
        return out(rep, 1)
    rep["ok"] = rep["compatible"]
    if not rep["compatible"]:
        rep["hint"] = "Project Hub est trop ancien pour ce skill : le mettre à jour."
    out(rep, 0 if rep["ok"] else 1)


def cmd_projects(c, args):
    out(c.request("GET", "/ai/projects"))


def cmd_find(c, args):
    f = find_project(c, args.path)
    out({"ok": bool(f), "project": f}, 0 if f else 1)


def cmd_context(c, args):
    pid = project_id(c, args)
    q = f"?start=1&agent={urllib.request.quote(args.agent)}" if args.start else ""
    out(c.request("GET", f"/ai/context/{pid}{q}"))


def cmd_get(c, args):
    pid = project_id(c, args)
    data = c.request("GET", f"/ai/projects/{pid}/{args.what}")
    if args.open and isinstance(data, list):
        closed = {"done", "validated", "verified", "closed", "rejected"}
        data = [x for x in data if x.get("status") not in closed]
    out(data)


def send_sync(c, pid, ops, *, dry=False, end=False, summary=None):
    body = {"project_id": pid, "ops": ops, "agent": os.environ.get("PH_AGENT", "claude-code")}
    if dry:
        body["dry_run"] = True
    if end:
        body["end_session"] = True
    if summary:
        body["summary"] = summary
    res = c.request("POST", "/ai/sync", body, timeout=60)
    if not dry and ops:
        res["verification"] = verify(c, pid, ops, res.get("results", []))
        res["all_verified"] = all(x["ok"] for x in res["verification"])
    return res


def cmd_set(c, args):
    pid = project_id(c, args)
    op = {"op": "update", "type": args.type, "id": args.id, "data": {"status": args.status}}
    if args.criteria_met:
        op["data"]["criteria_met"] = True
    if args.evidence:
        op["evidence"] = args.evidence
    if args.reason:
        op["reason"] = args.reason
    res = send_sync(c, pid, [op])
    out(res, 0 if res.get("all_verified", True) else 1)


def cmd_note(c, args):
    pid = project_id(c, args)
    out(send_sync(c, pid, [{"op": "note", "data": {"text": args.text}}]))


def cmd_sync(c, args):
    body = load_body(args.file) if args.file else {"ops": []}
    if isinstance(body, list):
        body = {"ops": body}
    pid = int(body.get("project_id") or project_id(c, args))
    ops = body.get("ops") or []
    if not ops and not args.end:
        raise PHError("Aucune opération dans le lot.", "Le fichier doit contenir une liste d'opérations ou {\"ops\": [...]}.")
    res = send_sync(c, pid, ops, dry=args.dry_run or bool(body.get("dry_run")), end=args.end, summary=args.summary)
    out(res, 0 if res.get("all_verified", True) else 1)


def cmd_propose(c, args):
    body = load_body(args.file)
    if body.get("kind") == "roadmap" and not body.get("project_id"):
        body["project_id"] = project_id(c, args)
    res = c.request("POST", "/ai/proposals", body)
    out({"ok": True, "proposal_id": res.get("id"), "status": res.get("status"),
         "next": "Demander à l'utilisateur de valider dans Project Hub → Propositions."})


def cmd_request(c, args):
    pid = project_id(c, args)
    out(c.request("POST", "/ai/requests", {"project_id": pid, "title": args.title, "description": args.description or ""}))


def cmd_check_locations(c, args):
    out(c.request("POST", f"/ai/projects/{project_id(c, args)}/locations/check", {}, timeout=120))


def cmd_compare(c, args):
    body = {"location_ids": args.ids}
    if args.subpath:
        body["subpath"] = args.subpath
    out(c.request("POST", f"/ai/projects/{project_id(c, args)}/locations/compare", body, timeout=1800))


def cmd_github_sync(c, args):
    out(c.request("POST", f"/ai/projects/{project_id(c, args)}/github/sync", {}, timeout=120))


def cmd_api_help(c, args):
    sys.stdout.write(c.request("GET", "/ai/help", auth=False))
    sys.exit(0)


def main(argv=None):
    ap = argparse.ArgumentParser(prog="ph.py", description="Client Project Hub pour agents (sortie JSON).")
    ap.add_argument("--url", help="adresse de Project Hub (sinon découverte automatique)")
    ap.add_argument("--timeout", type=float, default=15)
    sub = ap.add_subparsers(dest="cmd", required=True)

    def add(name, fn, help_, project=True):
        p = sub.add_parser(name, help=help_)
        if project:
            p.add_argument("--project", type=int, help="identifiant du projet (sinon : projet du dossier courant)")
        p.set_defaults(fn=fn)
        return p

    p = add("doctor", cmd_doctor, "diagnostic sans écriture", project=False); p.add_argument("--path")
    add("projects", cmd_projects, "liste des projets", project=False)
    p = add("find", cmd_find, "projet correspondant à un dossier", project=False); p.add_argument("--path")
    p = add("context", cmd_context, "contexte compact du projet")
    p.add_argument("--start", action="store_true", help="ouvre une session de travail")
    p.add_argument("--agent", default=os.environ.get("PH_AGENT", "claude-code"))
    p = add("get", cmd_get, "détail d'une liste")
    p.add_argument("what", choices=["tasks", "phases", "features", "issues", "requests", "locations", "location-reports", "github", "activity"])
    p.add_argument("--open", action="store_true", help="masquer les éléments terminés")
    p = add("set", cmd_set, "changer un statut (une opération)")
    p.add_argument("type", choices=["task", "feature", "issue", "phase"]); p.add_argument("id", type=int); p.add_argument("status")
    p.add_argument("--evidence"); p.add_argument("--reason"); p.add_argument("--criteria-met", action="store_true")
    p = add("note", cmd_note, "note d'historique"); p.add_argument("text")
    p = add("sync", cmd_sync, "envoyer un lot d'opérations (fichier JSON ou - pour stdin)")
    p.add_argument("file", nargs="?"); p.add_argument("--dry-run", action="store_true")
    p.add_argument("--end", action="store_true", help="ferme la session"); p.add_argument("--summary")
    p = add("propose", cmd_propose, "soumettre une proposition (roadmap ou import)"); p.add_argument("file")
    p = add("request", cmd_request, "consigner une demande de chantier"); p.add_argument("title"); p.add_argument("--description")
    add("check-locations", cmd_check_locations, "vérifier les emplacements (lecture seule)")
    p = add("compare", cmd_compare, "comparer des emplacements (lecture seule)"); p.add_argument("ids", type=int, nargs="+"); p.add_argument("--subpath")
    add("github-sync", cmd_github_sync, "resynchroniser GitHub (lecture seule)")
    add("api-help", cmd_api_help, "référence complète de l'API", project=False)

    args = ap.parse_args(argv)
    c = Client(args.url, args.timeout)
    try:
        args.fn(c, args)
    except PHError as e:
        res = {"ok": False, "error": e.error}
        if e.status:
            res["status"] = e.status
        if e.hint:
            res["hint"] = e.hint
        if e.details:
            res["details"] = e.details
        out(res, 1)


if __name__ == "__main__":
    main()
